begin;
set local role postgres;
insert into public.allowed_emails (email) values ('alice@x.test'), ('bob@x.test');
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'alice@x.test'),
  ('22222222-2222-2222-2222-222222222222', 'bob@x.test');
reset role;
do $$ begin
  -- Alice ตั้ง avatar ของตัวเองได้
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
end $$;
set local role authenticated;
update public.profiles set avatar_path = '11111111-1111-1111-1111-111111111111/avatar-1.jpg' where id = '11111111-1111-1111-1111-111111111111';
do $$ begin
  assert (select avatar_path from public.profiles where id = '11111111-1111-1111-1111-111111111111') like '1111%', 'ตั้ง avatar ของตัวเองไม่ได้';
  begin
    update public.profiles set avatar_path = '22222222-2222-2222-2222-222222222222/avatar.jpg' where id = '11111111-1111-1111-1111-111111111111';
    raise exception 'ควรถูกปฏิเสธ: ชี้ avatar ไปโฟลเดอร์ของคนอื่น';
  exception when others then
    if sqlerrm not like 'avatar_path%' then raise; end if;
  end;
  begin
    insert into storage.objects (bucket_id, name) values ('avatars', '22222222-2222-2222-2222-222222222222/x.jpg');
    raise exception 'ควรถูกปฏิเสธ: อัปโหลดลงโฟลเดอร์คนอื่น';
  exception when insufficient_privilege then null;
  end;
  insert into storage.objects (bucket_id, name) values ('avatars', '11111111-1111-1111-1111-111111111111/avatar-1.jpg');
  begin
    update public.profiles set first_bonus_claimed = true where id = '11111111-1111-1111-1111-111111111111';
    raise exception 'ควรถูกปฏิเสธ: แก้ first_bonus_claimed';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ begin
  assert (select count(*) from storage.objects where bucket_id = 'avatars') = 1, 'อัปโหลดโฟลเดอร์ตัวเองควรได้';
end $$;
rollback;
select 'AVATAR TESTS PASSED' as result;
