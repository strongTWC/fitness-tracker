-- FitCheck: AI Data Foundation (กลุ่ม, รหัสเชิญ, เช็คอินฝั่ง server, leaderboard ของกลุ่ม)
-- ต้องรันหลัง 0003_own_data_only.sql
--
-- หลักการ:
--  * ตารางใหม่ทั้งหมดเปิด RLS และไม่ให้ client เขียนตรง การเขียนทำผ่าน RPC (security definer) เท่านั้น
--  * ทุกฟังก์ชัน set search_path = '' จึงต้องอ้างชื่อ schema เต็มทุกครั้ง
--  * รหัสเชิญดิบแสดงครั้งเดียวตอนสร้าง/หมุนรหัส ใน DB เก็บแค่ sha256 (code_hash)
--  * ไม่ใช้ pgcrypto: gen_random_uuid() และ sha256() เป็นฟังก์ชันใน core ของ PostgreSQL 13+

-- ---------- app_settings ----------
create table public.app_settings (
  key text primary key check (char_length(key) between 1 and 64),
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
-- ไม่มี policy: client อ่าน/เขียนตรงไม่ได้ ฟังก์ชัน security definer เป็นผู้อ่านค่า

-- รัศมีเช็คอิน (เมตร) จากพิกัดสาขา
insert into public.app_settings (key, value) values
  ('checkin_radius_m', '150'::jsonb),
  -- จำนวนกลุ่มสูงสุดที่ผู้ใช้หนึ่งคนสร้างเป็นเจ้าของได้ (create_group)
  ('max_groups_per_user', '5'::jsonb);

-- ---------- groups / group_members / group_invites ----------
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index groups_owner_idx on public.groups (owner_id);

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create index group_members_user_idx on public.group_members (user_id);

-- หนึ่งกลุ่มมีรหัสเชิญที่ใช้งานได้ครั้งละหนึ่งรหัส (หมุนรหัส = เขียนทับแถวเดิม)
create table public.group_invites (
  group_id uuid primary key references public.groups (id) on delete cascade,
  code_hash text not null unique check (char_length(code_hash) = 64),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- ---------- invite_attempts (rate limit รหัสเชิญต่อชั่วโมง) ----------
create table public.invite_attempts (
  user_id uuid not null references public.profiles (id) on delete cascade,
  attempted_at timestamptz not null default now()
);

create index invite_attempts_user_time_idx
  on public.invite_attempts (user_id, attempted_at);

-- ---------- RLS ----------
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_invites enable row level security;
alter table public.invite_attempts enable row level security;

revoke all on public.groups, public.group_members, public.group_invites, public.invite_attempts
  from anon, authenticated;

-- ตรวจสมาชิกกลุ่มด้วย security definer เพื่อเลี่ยง policy ของ group_members อ้างตัวเองจนวนซ้ำ
create function public.is_group_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = p_group_id and gm.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.is_group_member(uuid) from public, anon;
grant execute on function public.is_group_member(uuid) to authenticated;

-- อ่านได้เฉพาะกลุ่มที่ตัวเองเป็นสมาชิก. เขียนไม่ได้ตรง (ใช้ RPC)
-- group_invites และ invite_attempts ไม่เปิดให้ client อ่านเลย
grant select on public.groups to authenticated;
create policy "groups_read_member" on public.groups
  for select to authenticated
  using (public.is_group_member(id));

grant select on public.group_members to authenticated;
create policy "group_members_read_member" on public.group_members
  for select to authenticated
  using (public.is_group_member(group_id));

-- ---------- ตัวช่วยภายใน: สร้างรหัสเชิญใหม่ให้กลุ่ม ----------
-- คืนรหัสดิบ (16 ตัวอักษร hex พิมพ์ใหญ่ = 64 บิต) และเวลาหมดอายุ. เก็บเฉพาะ hash
create function public.issue_group_invite(p_group_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
  v_expires timestamptz := now() + interval '7 days';
begin
  insert into public.group_invites (group_id, code_hash, expires_at, created_at)
  values (p_group_id, encode(sha256(convert_to(v_code, 'UTF8')), 'hex'), v_expires, now())
  on conflict (group_id) do update
    set code_hash = excluded.code_hash,
        expires_at = excluded.expires_at,
        created_at = excluded.created_at;

  return jsonb_build_object(
    'group_id', p_group_id,
    'invite_code', v_code,
    'expires_at', v_expires
  );
end;
$$;

-- เรียกได้จากฟังก์ชันอื่นเท่านั้น
revoke execute on function public.issue_group_invite(uuid) from public, anon, authenticated;

-- ---------- create_group ----------
-- คืน { group_id, invite_code, expires_at }. owner ถูกเพิ่มเข้า group_members ในทรานแซกชันเดียวกัน
create function public.create_group(p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text := trim(p_name);
  v_group_id uuid;
  v_max integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if v_name is null or char_length(v_name) not between 1 and 40 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;

  -- เพดานจำนวนกลุ่มที่เป็นเจ้าของ (ค่าใน app_settings ถ้าไม่มีใช้ 5)
  -- lock ต่อผู้ใช้ เพื่อให้ request ขนานกันแซงเพดานไม่ได้
  perform pg_advisory_xact_lock(hashtextextended('create_group:' || v_uid::text, 0));
  select coalesce((select (s.value #>> '{}')::integer from public.app_settings s
                   where s.key = 'max_groups_per_user'), 5)
  into v_max;
  if (select count(*) from public.groups g where g.owner_id = v_uid) >= v_max then
    raise exception 'group_limit_reached' using errcode = '54000';
  end if;

  insert into public.groups (name, owner_id) values (v_name, v_uid)
  returning id into v_group_id;

  insert into public.group_members (group_id, user_id, role)
  values (v_group_id, v_uid, 'owner');

  return public.issue_group_invite(v_group_id);
end;
$$;

-- ---------- rotate_group_invite ----------
-- เฉพาะเจ้าของกลุ่ม. รหัสเดิมใช้ไม่ได้ทันที
create function public.rotate_group_invite(p_group_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.groups g where g.id = p_group_id and g.owner_id = v_uid
  ) then
    raise exception 'not_owner' using errcode = '42501';
  end if;

  return public.issue_group_invite(p_group_id);
end;
$$;

-- ---------- join_group_by_code ----------
-- คืน { group_id, already_member }
-- รหัสผิด/หมดอายุ: คืน { group_id: null, already_member: false } โดยไม่ raise
--   (1) ถ้า raise ทรานแซกชันจะ rollback แถวใน invite_attempts ทำให้ rate limit ไร้ผล
--   (2) ไม่บอกผู้เรียกว่า "ไม่มีรหัสนี้" กับ "หมดอายุ" ต่างกัน
-- เกินโควตา: raise 'rate_limited' (ไม่ต้องบันทึกอะไรเพิ่ม)
create function public.join_group_by_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max_attempts constant integer := 10;  -- ครั้งต่อชั่วโมง
  v_uid uuid := (select auth.uid());
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'));
  v_group_id uuid;
  v_attempts integer;
  v_inserted integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  -- กัน request ขนานของผู้ใช้เดียวกันแซงโควตา
  perform pg_advisory_xact_lock(hashtextextended('invite_attempts:' || v_uid::text, 0));

  delete from public.invite_attempts
  where user_id = v_uid and attempted_at < now() - interval '1 day';

  select count(*) into v_attempts
  from public.invite_attempts
  where user_id = v_uid and attempted_at > now() - interval '1 hour';

  if v_attempts >= c_max_attempts then
    raise exception 'rate_limited' using errcode = '54000';
  end if;

  insert into public.invite_attempts (user_id) values (v_uid);

  select gi.group_id into v_group_id
  from public.group_invites gi
  where gi.code_hash = encode(sha256(convert_to(v_code, 'UTF8')), 'hex')
    and gi.expires_at > now();

  if v_group_id is null then
    return jsonb_build_object('group_id', null, 'already_member', false);
  end if;

  insert into public.group_members (group_id, user_id, role)
  values (v_group_id, v_uid, 'member')
  on conflict (group_id, user_id) do nothing;
  get diagnostics v_inserted = row_count;

  return jsonb_build_object('group_id', v_group_id, 'already_member', v_inserted = 0);
end;
$$;

-- ---------- check_in ----------
-- คืน { checkin_id, points, bonus_points, distance_m }
-- คะแนนแยกคอลัมน์ ไม่ทับซ้อนกัน: points = 20 เสมอ, bonus_points = 10 เฉพาะครั้งที่ได้โบนัสสตรีค 3 วัน
-- (leaderboard รวม points + bonus_points ดังนั้นเช็คอินที่ได้โบนัสมีค่ารวม 30)
create function public.check_in(p_gym_id text, p_lat double precision, p_lng double precision)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_points constant integer := 20;
  c_bonus_points constant integer := 10;
  v_uid uuid := (select auth.uid());
  v_gym public.gyms%rowtype;
  v_radius numeric;
  v_a double precision;
  v_distance double precision;
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_checkin_id text := gen_random_uuid()::text;
  v_inserted integer;
  v_streak_days integer;
  v_bonus integer := 0;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_lat is null or p_lng is null
     or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'invalid_location' using errcode = '22023';
  end if;

  select * into v_gym from public.gyms where id = p_gym_id and active;
  if not found then
    raise exception 'gym_not_found' using errcode = 'P0002';
  end if;

  -- ไม่มีค่ารัศมี = ปิดระบบ (fail closed) ไม่ใช่เช็คอินได้ทุกที่
  select (s.value #>> '{}')::numeric into v_radius
  from public.app_settings s where s.key = 'checkin_radius_m';
  if v_radius is null then
    raise exception 'config_missing' using errcode = 'P0002';
  end if;

  -- ระยะ haversine (เมตร)
  v_a := sin(radians(p_lat - v_gym.lat) / 2) ^ 2
       + cos(radians(v_gym.lat)) * cos(radians(p_lat))
         * sin(radians(p_lng - v_gym.lng) / 2) ^ 2;
  v_distance := 2 * 6371000 * asin(least(1, sqrt(v_a)));

  if v_distance > v_radius then
    raise exception 'too_far' using errcode = 'P0001';
  end if;

  -- unique index (user, gym, วันไทย) กันซ้ำ
  insert into public.checkins (id, user_id, gym_id, points, bonus_points)
  values (v_checkin_id, v_uid, p_gym_id, c_points, 0)
  on conflict do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    raise exception 'already_checked_in' using errcode = '23505';
  end if;

  -- สตรีค 3 วัน: มีเช็คอิน (สาขาใดก็ได้) ครบ วันนี้, เมื่อวาน, เมื่อวานซืน (วันไทย)
  select count(distinct (c.created_at at time zone 'Asia/Bangkok')::date) into v_streak_days
  from public.checkins c
  where c.user_id = v_uid
    and c.created_at >= ((v_today - 2)::timestamp at time zone 'Asia/Bangkok')
    and (c.created_at at time zone 'Asia/Bangkok')::date <= v_today;

  if v_streak_days >= 3 then
    -- atomic claim: คำสั่งเดียวเช็คและตั้งค่า ถ้ามี request ขนานกัน มีแค่ตัวเดียวที่ FOUND
    update public.profiles
    set first_bonus_claimed = true
    where id = v_uid and first_bonus_claimed = false;

    if found then
      update public.checkins set bonus_points = c_bonus_points where id = v_checkin_id;
      v_bonus := c_bonus_points;
    end if;
  end if;

  return jsonb_build_object(
    'checkin_id', v_checkin_id,
    'points', c_points,
    'bonus_points', v_bonus,
    'distance_m', round(v_distance::numeric, 1)
  );
end;
$$;

-- ---------- get_group_leaderboard ----------
-- คืนสมาชิกทุกคนของกลุ่ม (คะแนน 0 ถ้ายังไม่เช็คอินในเดือนนั้น) เรียงคะแนนมากไปน้อย
-- เฉพาะสมาชิกกลุ่มเรียกได้
create function public.get_group_leaderboard(p_group_id uuid, p_month text)
returns table (user_id uuid, display_name text, points bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_start timestamptz;
  v_end timestamptz;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_month is null or p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'invalid_month' using errcode = '22023';
  end if;
  if not public.is_group_member(p_group_id) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  -- คำนวณขอบเดือนในโดเมน timestamp (ไม่ใช่ timestamptz) เพื่อไม่ให้ขึ้นกับ timezone ของ session
  v_start := ((p_month || '-01')::date)::timestamp at time zone 'Asia/Bangkok';
  v_end := (((p_month || '-01')::date + interval '1 month'))::timestamp at time zone 'Asia/Bangkok';

  return query
  select gm.user_id,
         p.display_name,
         coalesce(sum(c.points + c.bonus_points), 0)::bigint as points
  from public.group_members gm
  join public.profiles p on p.id = gm.user_id
  left join public.checkins c
    on c.user_id = gm.user_id
   and c.created_at >= v_start
   and c.created_at < v_end
  where gm.group_id = p_group_id
  group by gm.user_id, p.display_name
  order by 3 desc, p.display_name, gm.user_id;
end;
$$;

-- ---------- สิทธิ์เรียกใช้ RPC ----------
revoke execute on function public.create_group(text) from public, anon;
revoke execute on function public.rotate_group_invite(uuid) from public, anon;
revoke execute on function public.join_group_by_code(text) from public, anon;
revoke execute on function public.check_in(text, double precision, double precision) from public, anon;
revoke execute on function public.get_group_leaderboard(uuid, text) from public, anon;

grant execute on function public.create_group(text) to authenticated;
grant execute on function public.rotate_group_invite(uuid) to authenticated;
grant execute on function public.join_group_by_code(text) to authenticated;
grant execute on function public.check_in(text, double precision, double precision) to authenticated;
grant execute on function public.get_group_leaderboard(uuid, text) to authenticated;
