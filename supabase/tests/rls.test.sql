-- ทดสอบ RLS และสิทธิ์ของ 0001_init.sql
-- รันบนฐานข้อมูลที่มี schema auth จำลองแบบ Supabase (ดู README ในโฟลเดอร์ supabase/)
-- ถ้ามี assertion ไหนไม่ผ่าน จะ raise exception และหยุดทันที

begin;

-- allowlist: Alice และ Bob อยู่ในรายการ, Eve ไม่อยู่
insert into public.allowed_emails (email) values ('alice@x.test'), ('bob@x.test');

-- คนนอก allowlist สมัครไม่ได้ (trigger ยกเลิกการสร้างบัญชี)
do $$ begin
  begin
    insert into auth.users (id, email, raw_user_meta_data) values
      ('33333333-3333-3333-3333-333333333333', 'eve@x.test', '{}');
    raise exception 'ควรถูกปฏิเสธ: คนนอก allowlist สมัครได้';
  exception when raise_exception then
    if sqlerrm not like 'FitCheck%' then raise; end if;
  end;
end $$;

-- ผู้ใช้ทดสอบ 2 คน (trigger จะสร้าง profiles ให้อัตโนมัติ)
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'alice@x.test', '{"name":"Alice"}'),
  ('22222222-2222-2222-2222-222222222222', 'bob@x.test', '{}');

do $$ begin
  assert (select display_name from public.profiles where id = '11111111-1111-1111-1111-111111111111') = 'Alice', 'trigger ควรใช้ name จาก metadata';
  assert (select display_name from public.profiles where id = '22222222-2222-2222-2222-222222222222') = 'ผู้เล่น', 'trigger ควร fallback เป็นค่าเริ่มต้น';
end $$;

-- ข้อมูลเช็คอิน (เขียนด้วย superuser ก่อนสลับ role)
insert into public.checkins (id, user_id, gym_id, points, bonus_points) values
  ('a-1', '11111111-1111-1111-1111-111111111111', 'ff-siam', 20, 0),
  ('a-2', '11111111-1111-1111-1111-111111111111', 'jetts-siam', 30, 10),
  ('b-1', '22222222-2222-2222-2222-222222222222', 'ff-siam', 20, 0);

insert into public.monthly_targets (user_id, month, target) values
  ('22222222-2222-2222-2222-222222222222', to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM'), 12);

-- ---- Unique index: 1 เช็คอินต่อสาขาต่อวัน ----
do $$ begin
  begin
    insert into public.checkins (id, user_id, gym_id, points) values
      ('a-dup', '11111111-1111-1111-1111-111111111111', 'ff-siam', 20);
    raise exception 'ควรถูกปฏิเสธ: เช็คอินซ้ำสาขาเดิมในวันเดียวกัน';
  exception when unique_violation then null;
  end;
end $$;

-- ---- Check constraints ----
do $$ begin
  begin
    insert into public.checkins (id, user_id, gym_id, points) values
      ('neg', '11111111-1111-1111-1111-111111111111', 'jetts-silom', -1);
    raise exception 'ควรถูกปฏิเสธ: PTS ติดลบ';
  exception when check_violation then null;
  end;
  begin
    insert into public.monthly_targets (user_id, month, target) values
      ('11111111-1111-1111-1111-111111111111', '2026-1', 10);
    raise exception 'ควรถูกปฏิเสธ: รูปแบบเดือนผิด';
  exception when check_violation then null;
  end;
end $$;

-- ================= ทดสอบในฐานะ authenticated: Alice =================
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","email":"alice@x.test"}', true);

do $$ begin
  assert (select count(*) from public.checkins) = 2, 'Alice ควรเห็นเฉพาะเช็คอินของตัวเอง (2 แถว)';
  assert (select count(*) from public.profiles) = 2, 'ทุกคนที่ล็อกอินควรเห็นชื่อของทุกคนได้';
  assert (select count(*) from public.gyms) = 8, 'ควรอ่านสาขาได้ 8 แถว';
  assert (select count(*) from public.monthly_targets) = 0, 'Alice ไม่ควรเห็น target ของ Bob';
end $$;

-- แก้ชื่อตัวเองได้
update public.profiles set display_name = 'Alice2' where id = '11111111-1111-1111-1111-111111111111';
do $$ begin
  assert (select display_name from public.profiles where id = '11111111-1111-1111-1111-111111111111') = 'Alice2', 'แก้ชื่อตัวเองไม่ได้';
end $$;

-- แก้ชื่อคนอื่นไม่ได้ (RLS กรองแถวออก ไม่ error)
update public.profiles set display_name = 'hacked' where id = '22222222-2222-2222-2222-222222222222';
do $$ begin
  assert (select display_name from public.profiles where id = '22222222-2222-2222-2222-222222222222') = 'ผู้เล่น', 'Alice แก้ชื่อของ Bob ได้ ซึ่งไม่ควรเกิดขึ้น';
end $$;

-- เปลี่ยน id ตัวเองไม่ได้ (with check)
do $$ begin
  begin
    update public.profiles set id = '33333333-3333-3333-3333-333333333333' where id = '11111111-1111-1111-1111-111111111111';
    raise exception 'ควรถูกปฏิเสธ: เปลี่ยน id ของ profile';
  exception when insufficient_privilege or check_violation then null;
  end;
end $$;

-- ไม่มีสิทธิ์อ่านคอลัมน์ภายใน
do $$ begin
  begin
    perform first_bonus_claimed from public.profiles limit 1;
    raise exception 'ควรถูกปฏิเสธ: อ่าน first_bonus_claimed';
  exception when insufficient_privilege then null;
  end;
end $$;

-- เขียนเช็คอินตรงไม่ได้
do $$ begin
  begin
    insert into public.checkins (id, user_id, gym_id, points) values
      ('forged', '11111111-1111-1111-1111-111111111111', 'jetts-rama9', 999);
    raise exception 'ควรถูกปฏิเสธ: insert checkins ตรง';
  exception when insufficient_privilege then null;
  end;
end $$;

-- target: ตัวเองทำได้, ของคนอื่นไม่ได้
insert into public.monthly_targets (user_id, month, target) values
  ('11111111-1111-1111-1111-111111111111', to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM'), 15);
do $$ begin
  begin
    insert into public.monthly_targets (user_id, month, target) values
      ('22222222-2222-2222-2222-222222222222', '2030-01', 5);
    raise exception 'ควรถูกปฏิเสธ: เขียน target ให้คนอื่น';
  exception when insufficient_privilege or check_violation then null;
  end;
end $$;

-- leaderboard: เห็นชื่อและผลรวม แต่ไม่เห็นรายการเช็คอินของคนอื่น
do $$ declare r record; begin
  select * into r from public.get_monthly_leaderboard(to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM')) where display_name = 'ผู้เล่น';
  assert r.points = 20, 'leaderboard ของ Bob ควรได้ 20 PTS';
  select * into r from public.get_monthly_leaderboard(to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM')) where display_name = 'Alice2';
  assert r.points = 60, 'leaderboard ของ Alice ควรได้ 60 PTS (20 + 30 + 10)';
end $$;

-- ================= ผู้ใช้ที่ไม่อยู่ใน allowlist (สร้างบัญชีก่อนมี allowlist) =================
reset role;
alter table auth.users disable trigger on_auth_user_created;
insert into auth.users (id, email, raw_user_meta_data) values
  ('33333333-3333-3333-3333-333333333333', 'eve@x.test', '{"name":"Eve"}');
alter table auth.users enable trigger on_auth_user_created;

select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","email":"eve@x.test"}', true);
set local role authenticated;
do $$ begin
  assert (select count(*) from public.profiles where id <> '33333333-3333-3333-3333-333333333333') = 0, 'คนนอก allowlist เห็นชื่อคนอื่น';
  assert (select count(*) from public.get_monthly_leaderboard(to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM'))) = 0, 'คนนอก allowlist เห็น leaderboard';
end $$;

-- ================= anon: ไม่มีสิทธิ์อะไร =================
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  begin perform 1 from public.profiles; raise exception 'anon อ่าน profiles ได้';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.gyms; raise exception 'anon อ่าน gyms ได้';
  exception when insufficient_privilege then null; end;
  begin perform * from public.get_monthly_leaderboard('2026-12'); raise exception 'anon เรียก leaderboard ได้';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
rollback;
select 'ALL RLS TESTS PASSED' as result;
