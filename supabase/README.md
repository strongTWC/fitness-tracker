# Supabase

- `migrations/` รันตามลำดับเลข ใน SQL Editor ของโปรเจกต์ Supabase
- `tests/` ทดสอบ RLS บน PostgreSQL ท้องถิ่น ไฟล์ `shim_*.sql` จำลอง schema `auth` และ `storage` ของ Supabase เท่านั้น ไม่ใช่ migration จริง

ลำดับการรันทดสอบ (บนฐานข้อมูลทดสอบว่าง):
1. `tests/shim_auth.sql` หรือ schema auth จำลอง (ดูด้านล่าง)
2. `migrations/0001_init.sql`
3. `tests/shim_storage.sql`
4. `migrations/0002_profile_avatar.sql`
5. `tests/rls.test.sql` และ `tests/avatar.test.sql`

schema auth จำลองต้องมี `auth.users(id uuid, raw_user_meta_data jsonb)` และฟังก์ชัน `auth.uid()` ที่อ่านค่าจาก `request.jwt.claim.sub`
