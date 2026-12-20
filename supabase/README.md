# Supabase

- `migrations/` รันตามลำดับเลข ใน SQL Editor ของโปรเจกต์ Supabase
- `tests/` ทดสอบ RLS บน PostgreSQL ท้องถิ่น ไฟล์ `shim_*.sql` จำลอง schema `auth` และ `storage` ของ Supabase เท่านั้น ไม่ใช่ migration จริง

ลำดับการรันทดสอบ (บนฐานข้อมูลทดสอบว่าง):
1. `tests/shim_auth.sql` (จำลอง schema auth และ role anon/authenticated)
2. `migrations/0001_init.sql`
3. `tests/shim_storage.sql`
4. `migrations/0002_profile_avatar.sql`
5. `migrations/0003_own_data_only.sql`
6. `tests/rls.test.sql` และ `tests/avatar.test.sql`

