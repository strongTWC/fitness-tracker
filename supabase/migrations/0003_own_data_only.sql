-- FitCheck: เปิดสมัครด้วย Google แบบสาธารณะ แต่ละคนเห็นเฉพาะข้อมูลของตัวเอง
-- ต้องรันหลัง 0002_profile_avatar.sql
-- เดิม (0001) ทุกคนที่ล็อกอินอ่านชื่อ/รูปของทุกคน และเรียก leaderboard เห็นคะแนนรวมของทุกคนได้

-- ---------- profiles: อ่านได้เฉพาะแถวของตัวเอง ----------
drop policy "profiles_read_names" on public.profiles;
create policy "profiles_read_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

-- ---------- leaderboard: คืนเฉพาะคะแนนของผู้เรียกเอง ----------
-- ถ้าภายหลังต้องการให้เพื่อนเห็นกันเอง ต้องเพิ่มระบบกลุ่มหรือเพื่อนก่อน แล้วค่อยขยายเงื่อนไขนี้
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
    and p.id = (select auth.uid())
  group by p.id, p.display_name
  order by points desc, p.display_name;
$$;
