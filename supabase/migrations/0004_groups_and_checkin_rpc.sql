-- FitCheck 0004: กลุ่ม, เช็คอินผ่าน RPC (คะแนนคิดในฐานข้อมูล), leaderboard ของกลุ่ม
-- ต้องรันหลัง 0003_own_data_only.sql
-- ⚠️ ไฟล์นี้ยังไม่ได้รันบน DB จริง ต้องให้ Tong อนุมัติก่อนรัน

-- ---------- profiles: ติดตามโบนัสสตรีคครั้งแรกต่อบัญชี (เดิมเก็บใน localStorage ต่อเบราว์เซอร์) ----------
alter table public.profiles
  add column if not exists first_bonus_claimed boolean not null default false;

-- ---------- groups ----------
-- จำกัดสูงสุด 5 กลุ่มต่อคน (นับจาก group_members ที่เป็นของผู้ใช้) บังคับใน create_group และ join_group_by_code
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  invite_code text not null unique check (char_length(invite_code) = 10),
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create index group_members_user_idx on public.group_members (user_id);

-- ฟังก์ชันตรวจสมาชิกเป็น security definer เพื่อไม่ให้ policy ของ group_members วนซ้ำตัวเอง
create or replace function public.is_group_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members m
    where m.group_id = p_group_id and m.user_id = (select auth.uid())
  );
$$;

alter table public.groups enable row level security;
alter table public.group_members enable row level security;

-- อ่านได้เฉพาะกลุ่มที่ตัวเองเป็นสมาชิก ไม่มี policy insert/update/delete: การเขียนทั้งหมดผ่าน RPC
create policy groups_read_member on public.groups
  for select to authenticated
  using (public.is_group_member(id));

create policy group_members_read_member on public.group_members
  for select to authenticated
  using (public.is_group_member(group_id));

-- ---------- create_group ----------
create or replace function public.create_group(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text := btrim(coalesce(p_name, ''));
  v_code text;
  v_group_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if char_length(v_name) not between 1 and 40 then raise exception 'invalid_group_name'; end if;

  perform pg_advisory_xact_lock(hashtext(v_uid::text));
  if (select count(*) from public.group_members gm where gm.user_id = v_uid) >= 5 then
    raise exception 'group_limit_reached';
  end if;

  loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    exit when not exists (select 1 from public.groups g where g.invite_code = v_code);
  end loop;

  insert into public.groups (name, owner_id, invite_code)
  values (v_name, v_uid, v_code)
  returning id into v_group_id;

  insert into public.group_members (group_id, user_id) values (v_group_id, v_uid);
  return v_group_id;
end;
$$;

-- ---------- rotate_group_invite: เฉพาะเจ้าของกลุ่ม ออกรหัสเชิญใหม่ (รหัสเดิมใช้ไม่ได้) ----------
create or replace function public.rotate_group_invite(p_group_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.groups g where g.id = p_group_id and g.owner_id = v_uid) then
    raise exception 'not_group_owner';
  end if;

  loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    exit when not exists (select 1 from public.groups g where g.invite_code = v_code);
  end loop;

  update public.groups set invite_code = v_code where id = p_group_id;
  return v_code;
end;
$$;

-- ---------- join_group_by_code ----------
create or replace function public.join_group_by_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_group_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select g.id into v_group_id from public.groups g where g.invite_code = v_code;
  if v_group_id is null then raise exception 'invalid_invite_code'; end if;

  -- เป็นสมาชิกอยู่แล้ว: คืนรหัสกลุ่มเดิมโดยไม่นับโควตาซ้ำ
  if exists (select 1 from public.group_members gm where gm.group_id = v_group_id and gm.user_id = v_uid) then
    return v_group_id;
  end if;

  perform pg_advisory_xact_lock(hashtext(v_uid::text));
  if (select count(*) from public.group_members gm where gm.user_id = v_uid) >= 5 then
    raise exception 'group_limit_reached';
  end if;

  insert into public.group_members (group_id, user_id) values (v_group_id, v_uid)
  on conflict do nothing;
  return v_group_id;
end;
$$;

-- ---------- check_in: คะแนนและเวลาคิดในฐานข้อมูล client ส่งแค่สาขาและ id ของรายการ ----------
-- กติกาเดิม: +20 ทุกครั้ง, +10 โบนัสครั้งเดียวต่อบัญชี เมื่อสตรีคถึง 3 วันต่อเนื่อง (นับวันตามเวลาไทย)
-- หนึ่งเช็คอินต่อสาขาต่อวัน บังคับด้วย unique index เดิม (ถ้าซ้ำจะได้ error 23505)
create or replace function public.check_in(p_gym_id text, p_client_id text)
returns table (
  checkin_id text,
  gym_id text,
  created_at timestamptz,
  points integer,
  bonus_points integer,
  streak integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_day date;
  v_prev date;
  v_streak integer := 0;
  v_bonus integer := 0;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.gyms g where g.id = p_gym_id) then raise exception 'unknown_gym'; end if;
  if char_length(coalesce(p_client_id, '')) not between 1 and 80 then raise exception 'invalid_client_id'; end if;

  -- สตรีคนับจากวันนี้ย้อนหลัง (รวมเช็คอินใหม่นี้ด้วย)
  for v_day in
    select d.day from (
      select (c.created_at at time zone 'Asia/Bangkok')::date as day
      from public.checkins c where c.user_id = v_uid
      union
      select v_today
    ) d
    order by d.day desc
  loop
    if v_streak = 0 then
      v_streak := 1;
      v_prev := v_day;
    elsif v_prev - v_day = 1 then
      v_streak := v_streak + 1;
      v_prev := v_day;
    else
      exit;
    end if;
  end loop;

  if v_streak >= 3 then
    update public.profiles p set first_bonus_claimed = true
    where p.id = v_uid and p.first_bonus_claimed = false;
    if found then v_bonus := 10; end if;
  end if;

  -- ถ้า insert ซ้ำ (สาขาเดิมวันเดิม หรือ id ซ้ำ) จะ error และ rollback การอัปเดตโบนัสด้วย
  insert into public.checkins (id, user_id, gym_id, created_at, points, bonus_points)
  values (p_client_id, v_uid, p_gym_id, now(), 20, v_bonus);

  return query
  select ck.id, ck.gym_id, ck.created_at, ck.points, ck.bonus_points, v_streak
  from public.checkins ck
  where ck.id = p_client_id and ck.user_id = v_uid;
end;
$$;

-- ---------- get_group_leaderboard: เฉพาะสมาชิกของกลุ่ม คืนชื่อ รูป และผลรวม PTS ของเดือน ----------
create or replace function public.get_group_leaderboard(p_group_id uuid, p_month text)
returns table (
  member_id uuid,
  display_name text,
  avatar_path text,
  points bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if not public.is_group_member(p_group_id) then raise exception 'not_group_member'; end if;

  return query
  select p.id, p.display_name, p.avatar_path,
         coalesce(sum(c.points + c.bonus_points), 0)::bigint
  from public.group_members gm
  join public.profiles p on p.id = gm.user_id
  left join public.checkins c
    on c.user_id = p.id
   and to_char(c.created_at at time zone 'Asia/Bangkok', 'YYYY-MM') = p_month
  where gm.group_id = p_group_id
  group by p.id, p.display_name, p.avatar_path
  order by 4 desc, p.display_name;
end;
$$;

-- ---------- สิทธิ์การเรียกใช้: เฉพาะผู้ใช้ที่ล็อกอินแล้ว ----------
revoke execute on function public.is_group_member(uuid) from public, anon;
grant execute on function public.is_group_member(uuid) to authenticated;

revoke execute on function public.create_group(text) from public, anon;
grant execute on function public.create_group(text) to authenticated;

revoke execute on function public.rotate_group_invite(uuid) from public, anon;
grant execute on function public.rotate_group_invite(uuid) to authenticated;

revoke execute on function public.join_group_by_code(text) from public, anon;
grant execute on function public.join_group_by_code(text) to authenticated;

revoke execute on function public.check_in(text, text) from public, anon;
grant execute on function public.check_in(text, text) to authenticated;

revoke execute on function public.get_group_leaderboard(uuid, text) from public, anon;
grant execute on function public.get_group_leaderboard(uuid, text) to authenticated;
