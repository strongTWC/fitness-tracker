import { createClient } from '@supabase/supabase-js'

// ค่าจาก GitHub Secrets ตอน build (ดู .github/workflows/deploy.yml)
// ใช้ publishable key เท่านั้น ห้ามใส่ service_role key ที่นี่
const url = import.meta.env.VITE_SUPABASE_URL
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const supabaseConfigured = Boolean(url && publishableKey)

// ถ้ายังไม่ได้ตั้งค่า จะเป็น null และแอปยังทำงานบน localStorage ตามเดิม
export const supabase = supabaseConfigured ? createClient(url, publishableKey) : null
