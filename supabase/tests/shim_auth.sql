-- จำลอง environment ของ Supabase สำหรับทดสอบ (ไม่ commit)
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key default gen_random_uuid(), raw_user_meta_data jsonb);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema public to anon, authenticated;
grant usage on schema auth to anon, authenticated;
-- Supabase ให้ anon/authenticated เรียกฟังก์ชันที่สร้างใหม่ใน public ได้อัตโนมัติ (default privileges)
-- จำลองไว้เพื่อให้ `revoke execute ... from anon` ใน migration มีผลให้ทดสอบเห็นจริง
alter default privileges in schema public grant execute on functions to anon, authenticated;
