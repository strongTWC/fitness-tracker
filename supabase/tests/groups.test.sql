-- ทดสอบ 0004_ai_data_foundation.sql (หมวด D ข้อ 1-12)
-- รันตามลำดับใน supabase/README.md (หลัง migration 0004) บนฐานข้อมูลที่มี shim_auth.sql
-- ถ้ามี assertion ไหนไม่ผ่านจะ raise exception และหยุดทันที ท้ายไฟล์ rollback ทุกอย่าง
--
-- ข้อ 1  create_group: คืน {group_id, invite_code, expires_at}, owner เป็นสมาชิก, DB เก็บแค่ hash,
--        จำกัดจำนวนกลุ่มต่อเจ้าของตาม app_settings.max_groups_per_user (ค่าเริ่มต้น 5)
-- ข้อ 2  join_group_by_code: สมาชิกใหม่ได้ already_member = false
-- ข้อ 3  join_group_by_code: เรียกซ้ำ idempotent already_member = true ไม่มีแถวซ้ำ
-- ข้อ 4  rotate_group_invite: เจ้าของหมุนรหัส รหัสเดิมใช้ไม่ได้ รหัสใหม่ใช้ได้
-- ข้อ 5  rotate_group_invite: ไม่ใช่เจ้าของถูกปฏิเสธ
-- ข้อ 6  join รหัสผิด: คืน group_id null ไม่เข้ากลุ่ม และบันทึกความพยายาม
-- ข้อ 7  join รหัสหมดอายุ: คืน group_id null
-- ข้อ 8  rate limit: 10 ครั้ง/ชั่วโมง ครั้งที่ 11 ถูกปฏิเสธ และหลังพ้น 1 ชั่วโมงใช้ได้อีก
-- ข้อ 9  check_in: ในรัศมี/นอกรัศมี/รัศมีจาก app_settings/พิกัดและสาขาไม่ถูกต้อง
-- ข้อ 10 check_in: สาขาเดิมซ้ำในวันเดียวกันถูกปฏิเสธ
-- ข้อ 11 check_in: โบนัสสตรีค 3 วัน ได้ครั้งเดียว (points = 20, bonus_points = 10 แยกกัน)
-- ข้อ 12 get_group_leaderboard + สิทธิ์: สมาชิกคะแนน 0 ยังแสดง, ตรวจรูปแบบเดือน, ไม่ใช่สมาชิกถูกปฏิเสธ,
--        anon/authenticated เข้าตารางและฟังก์ชันภายในตรงไม่ได้

begin;

-- ---------- ข้อมูลตั้งต้น ----------
insert into auth.users (id, raw_user_meta_data) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '{"name":"Alice"}'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '{"name":"Bob"}'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', '{"name":"Carol"}'),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', '{"name":"Dave"}'),
  ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', '{"name":"Erin"}'),
  ('ffffffff-ffff-ffff-ffff-ffffffffffff', '{"name":"Frank"}');

-- เก็บค่าที่ได้จาก RPC ข้ามขั้นตอน (ทดสอบเท่านั้น)
create table public.t_ctx (k text primary key, v jsonb not null);
grant all on public.t_ctx to authenticated;

-- ตรวจว่าคำสั่งถูกปฏิเสธด้วยข้อความที่คาดไว้ (รันด้วยสิทธิ์ของ role ปัจจุบัน)
create function public.t_expect_error(p_sql text, p_msg text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm like p_msg then return; end if;
    raise exception 'คาดว่า error "%" แต่ได้ "%" จาก: %', p_msg, sqlerrm, p_sql;
  end;
  raise exception 'ควรถูกปฏิเสธแต่สำเร็จ: %', p_sql;
end $$;

-- รัศมีตั้งต้นต้องมาจากการ seed ใน migration
do $$ begin
  assert (select value from public.app_settings where key = 'checkin_radius_m') = '150'::jsonb,
    'app_settings ควรมี checkin_radius_m = 150';
end $$;

-- ================= ข้อ 1: create_group (Alice) =================
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

do $$ declare r jsonb; v_gid uuid; begin
  r := public.create_group('  Team FC  ');
  insert into public.t_ctx values ('g1', r);
  v_gid := (r ->> 'group_id')::uuid;
  assert r ?& array['group_id', 'invite_code', 'expires_at'], 'create_group ต้องคืน group_id, invite_code, expires_at';
  assert (r ->> 'invite_code') ~ '^[0-9A-F]{16}$', 'invite_code ควรเป็น hex พิมพ์ใหญ่ 16 ตัว';
  assert (r ->> 'expires_at')::timestamptz > now() + interval '6 days', 'รหัสควรหมดอายุประมาณ 7 วัน';
  assert (select name from public.groups where id = v_gid) = 'Team FC', 'ชื่อกลุ่มควรถูก trim';
  assert (select role from public.group_members
          where group_id = v_gid and user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') = 'owner',
    'owner ต้องอยู่ใน group_members ทันทีที่สร้างกลุ่ม';
end $$;

select public.t_expect_error($$select public.create_group('')$$, 'invalid_name');
select public.t_expect_error($$select public.create_group(repeat('x', 41))$$, 'invalid_name');
select public.t_expect_error($$select public.create_group(null)$$, 'invalid_name');

-- client อ่านตาราง hash ตรงไม่ได้
select public.t_expect_error($$select * from public.group_invites$$, 'permission denied%');

reset role;
do $$ declare r jsonb; begin
  select v into r from public.t_ctx where k = 'g1';
  assert (select code_hash from public.group_invites where group_id = (r ->> 'group_id')::uuid)
       = encode(sha256(convert_to(r ->> 'invite_code', 'UTF8')), 'hex'),
    'DB ต้องเก็บ sha256 ของรหัสเชิญ';
  assert not exists (select 1 from public.group_invites where code_hash = r ->> 'invite_code'),
    'DB ต้องไม่เก็บรหัสดิบ';
end $$;

-- เพดานจำนวนกลุ่ม (Frank): สร้างได้ 5 กลุ่ม กลุ่มที่ 6 ถูกปฏิเสธ ปรับค่าใน app_settings แล้วสร้างได้เพิ่ม
select set_config('request.jwt.claim.sub', 'ffffffff-ffff-ffff-ffff-ffffffffffff', true);
do $$ declare i integer; begin
  for i in 1..5 loop perform public.create_group('Frank ' || i); end loop;
end $$;
select public.t_expect_error($$select public.create_group('Frank 6')$$, 'group_limit_reached');
reset role;
do $$ begin
  assert (select count(*) from public.groups where owner_id = 'ffffffff-ffff-ffff-ffff-ffffffffffff') = 5,
    'Frank ต้องมี 5 กลุ่มพอดี ไม่เกินเพดาน';
  assert (select count(*) from public.groups where owner_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') = 1,
    'เพดานนับแยกตามผู้ใช้ ไม่กระทบ Alice';
  update public.app_settings set value = '6'::jsonb where key = 'max_groups_per_user';
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'ffffffff-ffff-ffff-ffff-ffffffffffff', true);
select public.create_group('Frank 6');
select public.t_expect_error($$select public.create_group('Frank 7')$$, 'group_limit_reached');

-- ================= ข้อ 2-3: join (Bob) =================
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', true);

do $$ declare g jsonb; r jsonb; begin
  select v into g from public.t_ctx where k = 'g1';

  -- ข้อ 2: รหัสพิมพ์เล็กและมีขีด/เว้นวรรคก็ใช้ได้ (normalize)
  r := public.join_group_by_code(lower(substr(g ->> 'invite_code', 1, 8)) || ' - ' || substr(g ->> 'invite_code', 9));
  assert (r ->> 'group_id')::uuid = (g ->> 'group_id')::uuid, 'join ควรคืน group_id ของกลุ่ม';
  assert (r ->> 'already_member')::boolean = false, 'สมาชิกใหม่ already_member ต้องเป็น false';
  assert exists (select 1 from public.group_members
                 where group_id = (g ->> 'group_id')::uuid
                   and user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' and role = 'member'),
    'Bob ควรเป็น member';

  -- ข้อ 3: เรียกซ้ำ
  r := public.join_group_by_code(g ->> 'invite_code');
  assert (r ->> 'already_member')::boolean = true, 'เรียกซ้ำต้องได้ already_member = true';
  assert (r ->> 'group_id')::uuid = (g ->> 'group_id')::uuid, 'เรียกซ้ำยังคืน group_id เดิม';
  assert (select count(*) from public.group_members
          where group_id = (g ->> 'group_id')::uuid
            and user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') = 1, 'ต้องไม่มีแถวสมาชิกซ้ำ';
end $$;

-- ================= ข้อ 5: rotate โดยคนที่ไม่ใช่เจ้าของ =================
do $$ declare g jsonb; begin
  select v into g from public.t_ctx where k = 'g1';
  perform public.t_expect_error(
    format('select public.rotate_group_invite(%L)', g ->> 'group_id'), 'not_owner');
end $$;

select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', true);
do $$ declare g jsonb; begin
  select v into g from public.t_ctx where k = 'g1';
  perform public.t_expect_error(
    format('select public.rotate_group_invite(%L)', g ->> 'group_id'), 'not_owner');
  perform public.t_expect_error(
    format('select public.rotate_group_invite(%L)', gen_random_uuid()), 'not_owner');
end $$;

-- ================= ข้อ 4: rotate โดยเจ้าของ =================
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
do $$ declare g jsonb; r jsonb; begin
  select v into g from public.t_ctx where k = 'g1';
  r := public.rotate_group_invite((g ->> 'group_id')::uuid);
  insert into public.t_ctx values ('g1_rotated', r);
  assert r ?& array['group_id', 'invite_code', 'expires_at'], 'rotate ต้องคืน group_id, invite_code, expires_at';
  assert (r ->> 'group_id') = (g ->> 'group_id'), 'rotate ต้องคืน group_id เดิม';
  assert (r ->> 'invite_code') <> (g ->> 'invite_code'), 'รหัสใหม่ต้องต่างจากรหัสเดิม';
end $$;

-- รหัสเดิมใช้ไม่ได้ (Carol ลอง) และรหัสใหม่ใช้ได้ (Dave)
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', true);
do $$ declare g jsonb; r jsonb; begin
  select v into g from public.t_ctx where k = 'g1';
  r := public.join_group_by_code(g ->> 'invite_code');
  assert (r ->> 'group_id') is null, 'รหัสเดิมหลังหมุนต้องใช้ไม่ได้';
  assert not exists (select 1 from public.group_members where user_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'),
    'Carol ต้องไม่เข้ากลุ่มด้วยรหัสเก่า';
end $$;

select set_config('request.jwt.claim.sub', 'dddddddd-dddd-dddd-dddd-dddddddddddd', true);
do $$ declare g jsonb; r jsonb; begin
  select v into g from public.t_ctx where k = 'g1_rotated';
  r := public.join_group_by_code(g ->> 'invite_code');
  assert (r ->> 'group_id') = (g ->> 'group_id'), 'รหัสใหม่ต้องใช้ได้';
  assert (r ->> 'already_member')::boolean = false, 'Dave เป็นสมาชิกใหม่';
end $$;

-- ================= ข้อ 6: รหัสผิด (Carol) =================
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', true);
do $$ declare r jsonb; begin
  r := public.join_group_by_code('0000000000000000');
  assert (r ->> 'group_id') is null and (r ->> 'already_member')::boolean = false,
    'รหัสผิดต้องคืน group_id null และไม่ raise';
  r := public.join_group_by_code(null);
  assert (r ->> 'group_id') is null, 'รหัส null ต้องคืน group_id null';
  r := public.join_group_by_code('');
  assert (r ->> 'group_id') is null, 'รหัสว่างต้องคืน group_id null';
end $$;

reset role;
do $$ begin
  -- 1 ครั้งจากรหัสเก่า (ข้อ 4) + 3 ครั้งข้างบน: ความพยายามที่ล้มเหลวต้องไม่ถูก rollback
  assert (select count(*) from public.invite_attempts
          where user_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc') = 4,
    'ความพยายามที่ล้มเหลวต้องถูกบันทึกไว้ (invite_attempts)';
  assert not exists (select 1 from public.group_members where user_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'),
    'Carol ต้องไม่เข้ากลุ่ม';
end $$;

-- ================= ข้อ 7: รหัสหมดอายุ =================
do $$ declare g jsonb; begin
  select v into g from public.t_ctx where k = 'g1_rotated';
  update public.group_invites set expires_at = now() - interval '1 second'
  where group_id = (g ->> 'group_id')::uuid;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', true);
do $$ declare g jsonb; r jsonb; begin
  select v into g from public.t_ctx where k = 'g1_rotated';
  r := public.join_group_by_code(g ->> 'invite_code');
  assert (r ->> 'group_id') is null, 'รหัสหมดอายุต้องใช้ไม่ได้';
end $$;

-- เจ้าของหมุนรหัสใหม่ได้ตามปกติหลังหมดอายุ และรหัสใหม่ใช้ได้ (Erin จะใช้ในข้อ 8)
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
do $$ declare g jsonb; r jsonb; begin
  select v into g from public.t_ctx where k = 'g1';
  r := public.rotate_group_invite((g ->> 'group_id')::uuid);
  assert (r ->> 'expires_at')::timestamptz > now() + interval '6 days', 'รหัสใหม่ต้องมีอายุใหม่';
  insert into public.t_ctx values ('g1_fresh', r);
end $$;

-- ================= ข้อ 8: rate limit (Erin) =================
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', true);
do $$ declare r jsonb; i integer; begin
  for i in 1..10 loop
    r := public.join_group_by_code('BADCODE' || i);
    assert (r ->> 'group_id') is null, 'รหัสผิดครั้งที่ ' || i || ' ควรคืน null';
  end loop;
end $$;

-- ครั้งที่ 11 ถูกปฏิเสธ แม้ใช้รหัสถูก
do $$ declare g jsonb; begin
  select v into g from public.t_ctx where k = 'g1_fresh';
  perform public.t_expect_error(
    format('select public.join_group_by_code(%L)', g ->> 'invite_code'), 'rate_limited');
end $$;

reset role;
do $$ begin
  assert (select count(*) from public.invite_attempts
          where user_id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee') = 10,
    'ต้องมี 10 ความพยายามในตาราง (ครั้งที่ถูกปฏิเสธไม่ถูกนับเพิ่ม)';
  assert not exists (select 1 from public.group_members where user_id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'),
    'Erin ต้องไม่เข้ากลุ่มตอนถูก rate limit';
  -- ความพยายามที่เก่ากว่า 1 ชั่วโมงไม่นับ
  update public.invite_attempts set attempted_at = now() - interval '61 minutes'
  where user_id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', true);
do $$ declare g jsonb; r jsonb; begin
  select v into g from public.t_ctx where k = 'g1_fresh';
  r := public.join_group_by_code(g ->> 'invite_code');
  assert (r ->> 'group_id') = (g ->> 'group_id'), 'พ้น 1 ชั่วโมงแล้วต้องเข้ากลุ่มได้อีก';
end $$;

-- ================= ข้อ 9: check_in (Alice) =================
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

-- พิกัดสาขา ff-siam = 13.7466, 100.5347 ; ff-emquartier = 13.7318, 100.5697
do $$ declare r jsonb; begin
  r := public.check_in('ff-siam', 13.7466, 100.5347);
  assert (r ->> 'points')::int = 20, 'points ต้องเป็น 20';
  assert (r ->> 'bonus_points')::int = 0, 'ไม่มีสตรีค ต้องไม่ได้โบนัส';
  assert (r ->> 'distance_m')::numeric < 1, 'อยู่ตรงสาขา ระยะต้องใกล้ 0';
  assert exists (select 1 from public.checkins
                 where id = r ->> 'checkin_id'
                   and user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
                   and gym_id = 'ff-siam' and points = 20 and bonus_points = 0),
    'ต้องมีแถวเช็คอินของ Alice';
end $$;

-- นอกรัศมี (อยู่ที่ EmQuartier แต่เช็คอิน Jetts Silom ~ ไกลหลายกิโล)
select public.t_expect_error($$select public.check_in('jetts-silom', 13.7318, 100.5697)$$, 'too_far');
-- พิกัด/สาขาไม่ถูกต้อง
select public.t_expect_error($$select public.check_in('jetts-silom', null, 100.5341)$$, 'invalid_location');
select public.t_expect_error($$select public.check_in('jetts-silom', 91, 100.5341)$$, 'invalid_location');
select public.t_expect_error($$select public.check_in('jetts-silom', 13.7291, 181)$$, 'invalid_location');
select public.t_expect_error($$select public.check_in('jetts-silom', 'NaN'::float8, 100.5341)$$, 'invalid_location');
select public.t_expect_error($$select public.check_in('no-such-gym', 13.7291, 100.5341)$$, 'gym_not_found');

-- ห่างจากสาขา ~50 ม. (0.00045 องศาละติจูด): ผ่านที่รัศมี 150 แต่ไม่ผ่านที่ 10
do $$ declare r jsonb; begin
  r := public.check_in('jetts-silom', 13.7291 + 0.00045, 100.5341);
  assert (r ->> 'distance_m')::numeric between 40 and 60, 'ระยะควรประมาณ 50 ม. ได้ ' || (r ->> 'distance_m');
end $$;

reset role;
update public.app_settings set value = '10'::jsonb where key = 'checkin_radius_m';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
select public.t_expect_error($$select public.check_in('jetts-siam', 13.7445 + 0.00045, 100.5345)$$, 'too_far');

-- ลบค่ารัศมี = ปิดระบบ ไม่ใช่อนุญาตทุกที่
reset role;
delete from public.app_settings where key = 'checkin_radius_m';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
select public.t_expect_error($$select public.check_in('jetts-siam', 13.7445, 100.5345)$$, 'config_missing');

reset role;
insert into public.app_settings (key, value) values ('checkin_radius_m', '150'::jsonb);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);

-- ================= ข้อ 10: เช็คอินซ้ำสาขาเดิมวันเดียวกัน =================
select public.t_expect_error($$select public.check_in('ff-siam', 13.7466, 100.5347)$$, 'already_checked_in');
do $$ begin
  assert (select count(*) from public.checkins
          where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and gym_id = 'ff-siam') = 1,
    'เช็คอินซ้ำต้องไม่เพิ่มแถว';
  -- สาขาอื่นในวันเดียวกันทำได้ (ข้อ 9 เช็คอิน jetts-silom สำเร็จไปแล้ว)
  assert (select count(*) from public.checkins where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') = 2,
    'Alice ควรมี 2 เช็คอิน (สาขาต่างกัน)';
end $$;

-- ================= ข้อ 11: โบนัสสตรีค 3 วัน =================
-- Bob: มีเช็คอินเมื่อวานและเมื่อวานซืน -> เช็คอินวันนี้ครบ 3 วัน
-- Dave: มีเฉพาะเมื่อวาน -> เช็คอินวันนี้ได้ 2 วัน ยังไม่ครบ
reset role;
insert into public.checkins (id, user_id, gym_id, created_at, points) values
  ('bob-d1', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'ff-siam', now() - interval '1 day', 20),
  ('bob-d2', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'ff-siam', now() - interval '2 days', 20),
  ('dave-d1', 'dddddddd-dddd-dddd-dddd-dddddddddddd', 'ff-siam', now() - interval '1 day', 20);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-dddd-dddd-dddddddddddd', true);
do $$ declare r jsonb; begin
  r := public.check_in('jetts-siam', 13.7445, 100.5345);
  assert (r ->> 'bonus_points')::int = 0, 'สตรีค 2 วันต้องยังไม่ได้โบนัส';
end $$;

select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', true);
do $$ declare r jsonb; begin
  r := public.check_in('jetts-siam', 13.7445, 100.5345);
  assert (r ->> 'points')::int = 20 and (r ->> 'bonus_points')::int = 10,
    'สตรีค 3 วัน: points = 20 และ bonus_points = 10 แยกกัน';
  assert (select points = 20 and bonus_points = 10 from public.checkins where id = r ->> 'checkin_id'),
    'แถวเช็คอินต้องเก็บ points 20 / bonus_points 10';
end $$;

-- ได้โบนัสครั้งเดียว: เช็คอินอีกสาขาในวันถัดไปของสตรีคเดิมต้องไม่ได้ซ้ำ
select public.t_expect_error($$select public.check_in('jetts-siam', 13.7445, 100.5345)$$, 'already_checked_in');
do $$ declare r jsonb; begin
  r := public.check_in('jetts-silom', 13.7291, 100.5341);
  assert (r ->> 'bonus_points')::int = 0, 'โบนัสสตรีคต้องได้ครั้งเดียวต่อบัญชี';
end $$;

reset role;
do $$ begin
  assert (select first_bonus_claimed from public.profiles where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
    'Bob ต้องถูกตั้ง first_bonus_claimed = true';
  assert not (select first_bonus_claimed from public.profiles where id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'),
    'Dave (สตรีคไม่ครบ) ต้องไม่ถูกใช้สิทธิ์โบนัสทิ้ง';
  assert (select count(*) from public.checkins
          where user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' and bonus_points > 0) = 1,
    'Bob ต้องมีเช็คอินที่ได้โบนัสแค่ 1 แถว';
end $$;

-- กรณีสิทธิ์ถูกใช้ไปแล้วก่อนหน้า (เช่น อีก request ขนานกันแย่งไปก่อน) -> ไม่ได้โบนัสซ้ำ
-- Dave เติมสตรีคให้ครบ แต่ตั้งค่าสถานะว่าเคลมแล้ว
insert into public.checkins (id, user_id, gym_id, created_at, points) values
  ('dave-d2', 'dddddddd-dddd-dddd-dddd-dddddddddddd', 'ff-siam', now() - interval '2 days', 20);
update public.profiles set first_bonus_claimed = true where id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-dddd-dddd-dddddddddddd', true);
do $$ declare r jsonb; begin
  r := public.check_in('jetts-silom', 13.7291, 100.5341);
  assert (r ->> 'bonus_points')::int = 0, 'เคลมไปแล้ว ต้องไม่ได้โบนัสแม้สตรีคครบ';
end $$;

-- ================= ข้อ 12: leaderboard และสิทธิ์ =================
-- ใช้เดือนในอดีต (2020-01 / 2020-02) เพื่อไม่ให้ผลขึ้นกับวันที่รันและไม่ปนกับเช็คอินวันนี้
-- Alice: 20 (15 ม.ค.) + 20 (31 ม.ค. 23:59 เวลาไทย) = 40
-- Bob: 20 + 10 โบนัส (15 ม.ค.) = 30 ; 1 ก.พ. 00:00 เวลาไทยนับเป็นเดือนกุมภาพันธ์
-- Dave: ไม่มีเช็คอินเดือนมกราคม = 0 แต่ต้องยังแสดง ; Carol ไม่ใช่สมาชิกจึงไม่ปรากฏ
reset role;
insert into public.checkins (id, user_id, gym_id, created_at, points, bonus_points) values
  ('lb-a1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'ff-siam', '2020-01-15 10:00:00+07', 20, 0),
  ('lb-a2', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'jetts-siam', '2020-01-31 23:59:00+07', 20, 0),
  ('lb-b1', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'ff-siam', '2020-01-15 10:00:00+07', 20, 10),
  ('lb-b2', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'ff-siam', '2020-02-01 00:00:00+07', 20, 0),
  ('lb-c1', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'ff-siam', '2020-01-15 10:00:00+07', 20, 0);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', true);

do $$ declare g jsonb; v_names text; v_points text; begin
  select v into g from public.t_ctx where k = 'g1';

  select string_agg(display_name, ',' order by ord), string_agg(points::text, ',' order by ord)
  into v_names, v_points
  from (select l.*, row_number() over () as ord
        from public.get_group_leaderboard((g ->> 'group_id')::uuid, '2020-01') l) s;
  -- สมาชิกกลุ่ม: Alice, Bob, Dave, Erin (Erin เข้าในข้อ 8)
  assert v_names = 'Alice,Bob,Dave,Erin', 'มกราคม: ต้องแสดงสมาชิกทุกคนเรียงตามคะแนน ได้ ' || v_names;
  assert v_points = '40,30,0,0', 'มกราคม: คะแนนต้องเป็น 40,30,0,0 ได้ ' || v_points;

  select string_agg(display_name, ',' order by ord), string_agg(points::text, ',' order by ord)
  into v_names, v_points
  from (select l.*, row_number() over () as ord
        from public.get_group_leaderboard((g ->> 'group_id')::uuid, '2020-02') l) s;
  assert v_names = 'Bob,Alice,Dave,Erin' and v_points = '20,0,0,0',
    'กุมภาพันธ์: ขอบเขตเดือนตามเวลาไทย ได้ ' || v_names || ' / ' || v_points;

  -- เดือนที่ไม่มีใครเช็คอินเลย: ทุกคนยังแสดงด้วย 0
  assert (select count(*) from public.get_group_leaderboard((g ->> 'group_id')::uuid, '2019-06')) = 4
     and (select sum(points) from public.get_group_leaderboard((g ->> 'group_id')::uuid, '2019-06')) = 0,
    'เดือนว่าง: สมาชิกทุกคนต้องแสดงพร้อม 0';

  -- ผลต้องไม่ขึ้นกับ timezone ของ session
  set local timezone = 'America/New_York';
  assert (select string_agg(points::text, ',') from public.get_group_leaderboard((g ->> 'group_id')::uuid, '2020-01')) = '40,30,0,0',
    'ผลต้องไม่ขึ้นกับ timezone ของ session';
  set local timezone = 'UTC';

  -- Carol (ไม่ใช่สมาชิก) ไม่ถูกนับ
  assert not exists (select 1 from public.get_group_leaderboard((g ->> 'group_id')::uuid, '2020-01') where display_name = 'Carol'),
    'ผู้ที่ไม่ใช่สมาชิกต้องไม่ปรากฏ';
end $$;

-- รูปแบบเดือนไม่ถูกต้อง
do $$ declare g jsonb; m text; begin
  select v into g from public.t_ctx where k = 'g1';
  foreach m in array array['2020-13', '2020-00', '2020-1', '20-01', '2020-01-01', '2020/01', ' 2020-01', '2020-01 ', '', 'abcd-ef', '2020-01''; drop table x;--'] loop
    perform public.t_expect_error(
      format('select * from public.get_group_leaderboard(%L, %L)', g ->> 'group_id', m), 'invalid_month');
  end loop;
  perform public.t_expect_error(
    format('select * from public.get_group_leaderboard(%L, null)', g ->> 'group_id'), 'invalid_month');
end $$;

-- ไม่ใช่สมาชิก / ไม่มีกลุ่ม
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', true);
do $$ declare g jsonb; begin
  select v into g from public.t_ctx where k = 'g1';
  perform public.t_expect_error(
    format('select * from public.get_group_leaderboard(%L, ''2020-01'')', g ->> 'group_id'), 'not_a_member');
  perform public.t_expect_error(
    format('select * from public.get_group_leaderboard(%L, ''2020-01'')', gen_random_uuid()), 'not_a_member');
  -- RLS: Carol มองไม่เห็นกลุ่มหรือสมาชิกของกลุ่มที่ไม่ได้อยู่
  assert (select count(*) from public.groups) = 0, 'Carol ต้องไม่เห็นกลุ่มที่ไม่ได้เป็นสมาชิก';
  assert (select count(*) from public.group_members) = 0, 'Carol ต้องไม่เห็นสมาชิกกลุ่มอื่น';
end $$;

-- สมาชิกเห็นกลุ่มและรายชื่อสมาชิกของกลุ่มตัวเอง
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', true);
do $$ begin
  assert (select count(*) from public.groups) = 1, 'Bob ควรเห็น 1 กลุ่ม';
  assert (select count(*) from public.group_members) = 4, 'Bob ควรเห็นสมาชิก 4 คนของกลุ่ม';
end $$;

-- authenticated เขียน/อ่านตารางภายในตรงไม่ได้ และเรียกฟังก์ชันภายในไม่ได้
select public.t_expect_error($$insert into public.groups (name, owner_id) values ('x', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')$$, 'permission denied%');
select public.t_expect_error($$insert into public.group_members (group_id, user_id) values (gen_random_uuid(), 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')$$, 'permission denied%');
select public.t_expect_error($$insert into public.checkins (id, user_id, gym_id, points) values ('hack', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'ff-siam', 100)$$, 'permission denied%');
select public.t_expect_error($$update public.profiles set first_bonus_claimed = false where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'$$, 'permission denied%');
select public.t_expect_error($$select * from public.app_settings$$, 'permission denied%');
select public.t_expect_error($$update public.app_settings set value = '100000'::jsonb$$, 'permission denied%');
select public.t_expect_error($$select * from public.invite_attempts$$, 'permission denied%');
select public.t_expect_error($$delete from public.invite_attempts$$, 'permission denied%');
select public.t_expect_error($$select public.issue_group_invite(gen_random_uuid())$$, 'permission denied for function%');

-- anon: เรียก RPC ใดๆ ไม่ได้ และอ่านตารางใหม่ไม่ได้
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select public.t_expect_error($$select public.create_group('x')$$, 'permission denied for function%');
select public.t_expect_error($$select public.rotate_group_invite(gen_random_uuid())$$, 'permission denied for function%');
select public.t_expect_error($$select public.join_group_by_code('AAAAAAAAAAAAAAAA')$$, 'permission denied for function%');
select public.t_expect_error($$select public.check_in('ff-siam', 13.7466, 100.5347)$$, 'permission denied for function%');
select public.t_expect_error($$select * from public.get_group_leaderboard(gen_random_uuid(), '2020-01')$$, 'permission denied for function%');
select public.t_expect_error($$select * from public.groups$$, 'permission denied%');
select public.t_expect_error($$select * from public.group_members$$, 'permission denied%');
select public.t_expect_error($$select * from public.app_settings$$, 'permission denied%');

-- authenticated ที่ไม่มี JWT sub (auth.uid() เป็น null) ถูกปฏิเสธ
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '', true);
select public.t_expect_error($$select public.create_group('x')$$, 'not_authenticated');
select public.t_expect_error($$select public.join_group_by_code('AAAAAAAAAAAAAAAA')$$, 'not_authenticated');
select public.t_expect_error($$select public.check_in('ff-siam', 13.7466, 100.5347)$$, 'not_authenticated');
select public.t_expect_error($$select * from public.get_group_leaderboard(gen_random_uuid(), '2020-01')$$, 'not_authenticated');

reset role;
rollback;
select 'ALL GROUP TESTS PASSED' as result;
