-- FitCheck: ตารางพื้นฐาน + Row Level Security (PR 1)
-- ยังไม่มี RPC สำหรับเช็คอิน (PR 3). ตอนนี้ไม่มีโค้ดฝั่ง UI เรียกใช้ตารางเหล่านี้

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'ผู้เล่น'
    check (char_length(display_name) between 1 and 40),
  first_bonus_claimed boolean not null default false,
  created_at timestamptz not null default now()
);

-- สร้างแถว profile ให้อัตโนมัติเมื่อมีผู้ใช้สมัครใหม่
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(left(trim(new.raw_user_meta_data ->> 'name'), 40), ''), 'ผู้เล่น')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------- gyms ----------
create table public.gyms (
  id text primary key check (char_length(id) between 1 and 64),
  name text not null,
  brand text not null,
  address text not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  active boolean not null default true
);

insert into public.gyms (id, name, brand, address, lat, lng) values
  ('ff-centralworld', 'Fitness First — CentralWorld', 'Fitness First', 'ชั้น 3 CentralWorld, ราชประสงค์', 13.7466, 100.5393),
  ('ff-siam', 'Fitness First — Siam Paragon', 'Fitness First', 'ชั้น 3 Siam Paragon, ปทุมวัน', 13.7466, 100.5347),
  ('ff-emquartier', 'Fitness First — The EmQuartier', 'Fitness First', 'ชั้น 3 The EmQuartier, พร้อมพงษ์', 13.7318, 100.5697),
  ('ff-qhouse', 'Fitness First — Q House Lumpini', 'Fitness First', 'Q House Lumpini, ถนนสาทรใต้', 13.7259, 100.5412),
  ('jetts-siam', 'Jetts 24 Hour Fitness — Siam Square One', 'Jetts', 'ชั้น 5 Siam Square One, ปทุมวัน', 13.7445, 100.5345),
  ('jetts-silom', 'Jetts 24 Hour Fitness — Silom Complex', 'Jetts', 'ชั้น 4 Silom Complex, สีลม', 13.7291, 100.5341),
  ('jetts-rama9', 'Jetts 24 Hour Fitness — Central Rama 9', 'Jetts', 'ชั้น 6 Central Rama 9, พระราม 9', 13.7586, 100.5662),
  ('jetts-ratchada', 'Jetts 24 Hour Fitness — The Street Ratchada', 'Jetts', 'ชั้น 2 The Street Ratchada, รัชดาภิเษก', 13.7692, 100.5748);

-- ---------- checkins ----------
-- id เป็นค่าที่ client สร้าง (รูปแบบเดิมจาก localStorage) ใช้กันบันทึกซ้ำตอนนำเข้า
create table public.checkins (
  id text primary key check (char_length(id) between 1 and 80),
  user_id uuid not null references public.profiles (id) on delete cascade,
  gym_id text not null references public.gyms (id),
  created_at timestamptz not null default now(),
  points integer not null check (points between 0 and 100),
  bonus_points integer not null default 0 check (bonus_points between 0 and 100)
);

-- หนึ่งเช็คอินต่อสาขาต่อวัน (วันตามเวลาไทย)
create unique index checkins_one_per_gym_per_day
  on public.checkins (user_id, gym_id, ((created_at at time zone 'Asia/Bangkok')::date));

create index checkins_user_month_idx on public.checkins (user_id, created_at);

-- ---------- monthly_targets ----------
create table public.monthly_targets (
  user_id uuid not null references public.profiles (id) on delete cascade,
  month text not null check (month ~ '^[0-9]{4}-[0-9]{2}$'),
  target integer not null check (target between 1 and 31),
  primary key (user_id, month)
);

-- ---------- Row Level Security ----------
alter table public.profiles enable row level security;
alter table public.gyms enable row level security;
alter table public.checkins enable row level security;
alter table public.monthly_targets enable row level security;

revoke all on public.profiles, public.gyms, public.checkins, public.monthly_targets from anon, authenticated;

-- profiles: ทุกคนที่ล็อกอินอ่านชื่อได้ (เฉพาะคอลัมน์ id, display_name)
-- แก้ได้เฉพาะชื่อของตัวเอง
grant select (id, display_name) on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
create policy "profiles_read_names" on public.profiles
  for select to authenticated using (true);
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- gyms: อ่านอย่างเดียว
grant select on public.gyms to authenticated;
create policy "gyms_read" on public.gyms
  for select to authenticated using (true);

-- checkins: อ่านได้เฉพาะของตัวเอง, ไม่มี insert/update/delete ตรง
-- การเขียนจะทำผ่าน RPC ใน PR 3 เพื่อให้ server คิดเวลาและ PTS เอง
grant select on public.checkins to authenticated;
create policy "checkins_read_own" on public.checkins
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- monthly_targets: จัดการได้เฉพาะของตัวเอง
grant select, insert, update, delete on public.monthly_targets to authenticated;
create policy "targets_own" on public.monthly_targets
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ---------- Leaderboard ----------
-- คืนเฉพาะชื่อและผลรวม PTS ของเดือน ไม่เปิดเผยรายการเช็คอินของคนอื่น
-- เป็น security definer จึงข้าม RLS ของ checkins ได้ แต่ output จำกัดแค่นี้
create function public.get_monthly_leaderboard(p_month text)
returns table (display_name text, points bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select p.display_name, coalesce(sum(c.points + c.bonus_points), 0)::bigint as points
  from public.profiles p
  join public.checkins c on c.user_id = p.id
  where to_char(c.created_at at time zone 'Asia/Bangkok', 'YYYY-MM') = p_month
  group by p.id, p.display_name
  order by points desc, p.display_name;
$$;

revoke execute on function public.get_monthly_leaderboard(text) from public, anon;
grant execute on function public.get_monthly_leaderboard(text) to authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
