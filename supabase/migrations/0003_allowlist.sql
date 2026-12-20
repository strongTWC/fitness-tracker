-- FitCheck: จำกัดการใช้งานเฉพาะเพื่อนที่ได้รับเชิญ (allowlist)
-- ต้องรันหลัง 0002_profile_avatar.sql
--
-- ก่อนรัน: ใส่อีเมล Google ของตัวเองลงใน allowed_emails ก่อน ไม่งั้นบัญชีใหม่ของคุณจะสมัครไม่ได้
-- (บัญชีที่ล็อกอินอยู่แล้วยังใช้ได้ เพราะ trigger ทำงานเฉพาะตอนสร้างบัญชีใหม่)
-- บัญชีคนนอกที่สร้างไปก่อนหน้านี้ migration นี้ไม่ได้ลบให้ ต้องลบแยกด้วยมือ

-- ---------- allowed_emails ----------
create table public.allowed_emails (
  email text primary key check (email = lower(email) and char_length(email) between 3 and 254)
);

alter table public.allowed_emails enable row level security;
revoke all on public.allowed_emails from anon, authenticated;
-- ไม่มี policy: client อ่านหรือแก้รายการนี้ไม่ได้ เพิ่มเพื่อนผ่าน SQL Editor เท่านั้น

-- ใช้ภายในฐานข้อมูลเท่านั้น (trigger และฟังก์ชันด้านล่าง) ไม่เปิดให้ client เรียกตรง
-- ค่า null หรือไม่อยู่ในรายการ = false (fail closed)
create function public.is_email_allowed(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.allowed_emails where email = lower(p_email));
$$;
revoke execute on function public.is_email_allowed(text) from public, anon, authenticated;

-- เช็คเฉพาะอีเมลของผู้ที่เรียกอยู่ เพื่อไม่ให้ใครใช้ฟังก์ชันนี้ทดสอบอีเมลของคนอื่นได้
create function public.is_current_user_allowed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_email_allowed((select auth.jwt() ->> 'email'));
$$;
revoke execute on function public.is_current_user_allowed() from public, anon;
grant execute on function public.is_current_user_allowed() to authenticated;

-- ---------- trigger: ไม่อนุญาตให้สร้างบัญชีถ้าอีเมลไม่อยู่ในรายการ ----------
-- raise ใน trigger ของ auth.users ทำให้การสร้างบัญชีถูกยกเลิกทั้งหมด (ไม่เหลือบัญชีค้าง)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_email_allowed(new.email) then
    raise exception 'FitCheck เปิดให้เฉพาะเพื่อนที่ได้รับเชิญ' using errcode = 'P0001';
  end if;

  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(left(trim(new.raw_user_meta_data ->> 'name'), 40), ''), 'ผู้เล่น')
  );
  return new;
end;
$$;

-- ---------- profiles: อ่านชื่อได้เฉพาะเพื่อนที่อยู่ในรายการ (และแถวของตัวเอง) ----------
drop policy "profiles_read_names" on public.profiles;
create policy "profiles_read_names" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id or (select public.is_current_user_allowed()));

-- ---------- leaderboard: เฉพาะเพื่อนที่อยู่ในรายการ ----------
create or replace function public.get_monthly_leaderboard(p_month text)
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
    and public.is_current_user_allowed()
  group by p.id, p.display_name
  order by points desc, p.display_name;
$$;
