import { supabase } from './supabase'

export const AVATAR_BUCKET = 'avatars'
export const NAME_MAX = 40

export function cleanDisplayName(raw) {
  const name = String(raw ?? '').trim()
  if (name.length < 1 || name.length > NAME_MAX) {
    return { name: null, error: `ชื่อเล่นต้องมี 1–${NAME_MAX} ตัวอักษร` }
  }
  return { name, error: null }
}

export async function fetchProfile(userId) {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('profiles')
    .select('display_name, avatar_path')
    .eq('id', userId)
    .maybeSingle()
  if (error) return null
  return data
}

export async function updateDisplayName(userId, name) {
  if (!supabase) return { error: new Error('Supabase ยังไม่ได้ตั้งค่า') }
  const { error } = await supabase
    .from('profiles')
    .update({ display_name: name })
    .eq('id', userId)
  return { error }
}

export function avatarPublicUrl(path) {
  if (!supabase || !path) return null
  const { data } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path)
  return data.publicUrl
}

// อัปโหลดไฟล์ใหม่ (ชื่อไม่ซ้ำ เพื่อไม่ให้ cache เก่าค้าง) แล้วชี้ profile มาที่ไฟล์นี้
// ถ้าบันทึก profile ไม่สำเร็จ จะลบไฟล์ที่เพิ่งอัปโหลดทิ้ง ไม่ให้มีไฟล์กำพร้า
export async function uploadAvatar(userId, blob) {
  if (!supabase) return { path: null, error: new Error('Supabase ยังไม่ได้ตั้งค่า') }
  const path = `${userId}/avatar-${Date.now()}.jpg`
  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' })
  if (uploadError) return { path: null, error: uploadError }

  const { error: updateError } = await supabase
    .from('profiles')
    .update({ avatar_path: path })
    .eq('id', userId)
  if (updateError) {
    await supabase.storage.from(AVATAR_BUCKET).remove([path])
    return { path: null, error: updateError }
  }
  return { path, error: null }
}

// ลบไฟล์เก่าหลังเปลี่ยนรูปสำเร็จแล้วเท่านั้น (best effort)
export async function removeAvatarFile(path) {
  if (!supabase || !path) return
  await supabase.storage.from(AVATAR_BUCKET).remove([path])
}
