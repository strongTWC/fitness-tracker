-- FitCheck: ชื่อเล่นและรูปโปรไฟล์ (PR: profile edit)
-- ต้องรันหลัง 0001_init.sql

-- ---------- profiles.avatar_path ----------
alter table public.profiles
  add column avatar_path text check (avatar_path is null or char_length(avatar_path) <= 200);

-- อนุญาตให้ client อ่านและแก้คอลัมน์นี้ (ชื่อเล่นมีสิทธิ์อยู่แล้วจาก 0001)
grant select (avatar_path) on public.profiles to authenticated;
grant update (avatar_path) on public.profiles to authenticated;

-- avatar_path ต้องชี้ไปที่โฟลเดอร์ของตัวเองเท่านั้น (<uid>/...)
-- RLS ของ UPDATE ตรวจแถวไม่ได้ว่า path เป็นของใคร จึงใช้ trigger
create function public.check_avatar_owner()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.avatar_path is not null
     and left(new.avatar_path, char_length(new.id::text) + 1) <> new.id::text || '/' then
    raise exception 'avatar_path ต้องอยู่ในโฟลเดอร์ของผู้ใช้เอง';
  end if;
  return new;
end;
$$;

create trigger profiles_check_avatar_owner
before insert or update of avatar_path on public.profiles
for each row execute function public.check_avatar_owner();

-- ---------- Storage bucket: avatars ----------
-- bucket เป็น public เพื่อให้ URL ใช้แสดงรูปได้โดยไม่ต้องมี token
-- ผู้ที่รู้ URL เต็มเปิดดูรูปได้ ไม่มีการ list ไฟล์ทั้งหมด
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- เขียนได้เฉพาะในโฟลเดอร์ <uid>/ ของตัวเอง
create policy "avatars_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- อ่านรายการไฟล์ของตัวเองได้ (ต้องมีเพื่อให้ upload/ลบไฟล์เดิมทำงานได้)
create policy "avatars_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
