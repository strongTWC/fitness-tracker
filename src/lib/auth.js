import { supabase } from './supabase'

// ใช้ได้เมื่อ Supabase ถูกตั้งค่าแล้วเท่านั้น (supabase เป็น null ถ้าไม่ได้ตั้งค่า)
export const authAvailable = Boolean(supabase)

export async function getCurrentUser() {
  if (!supabase) return null
  const { data, error } = await supabase.auth.getSession()
  if (error) return null
  return data.session?.user ?? null
}

export function onAuthChange(callback) {
  if (!supabase) return () => {}
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session?.user ?? null)
  })
  return () => data.subscription.unsubscribe()
}

export async function signInWithGoogle() {
  if (!supabase) return { error: new Error('Supabase ยังไม่ได้ตั้งค่า') }
  // กลับมาที่หน้าแอปตาม base path ของ GitHub Pages (/fitness-tracker/ ตอน build)
  const redirectTo = new URL(import.meta.env.BASE_URL, window.location.origin).href
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo },
  })
  return { error }
}

export async function signOut() {
  if (!supabase) return { error: null }
  const { error } = await supabase.auth.signOut()
  return { error }
}

// ชื่อที่แสดงจากตาราง profiles (ดู RLS ใน migration 0001: ทุกคนที่ล็อกอินอ่าน display_name ได้)
export async function fetchDisplayName(userId) {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('profiles')
    .select('display_name')
    .eq('id', userId)
    .maybeSingle()
  if (error) return null
  return data?.display_name ?? null
}
