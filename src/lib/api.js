import { supabase } from './supabase'

// ทุกการเรียก backend อยู่ที่นี่ที่เดียว คะแนนและเวลาคิดใน RPC ฝั่งฐานข้อมูล client ไม่ส่งคะแนนเอง

const MESSAGES = {
  not_authenticated: 'กรุณาเข้าสู่ระบบก่อน',
  unknown_gym: 'ไม่พบสาขานี้ในระบบ',
  invalid_client_id: 'ข้อมูลการเช็คอินไม่ถูกต้อง',
  group_limit_reached: 'เข้าได้สูงสุด 5 กลุ่มต่อคน',
  invalid_group_name: 'ชื่อกลุ่มต้องมี 1–40 ตัวอักษร',
  invalid_invite_code: 'รหัสเชิญไม่ถูกต้องหรือถูกเปลี่ยนแล้ว',
  not_group_owner: 'เฉพาะเจ้าของกลุ่มเท่านั้นที่ออกรหัสใหม่ได้',
  not_group_member: 'คุณไม่ได้เป็นสมาชิกของกลุ่มนี้',
}

// แปลง error จาก Supabase เป็นข้อความไทย ใช้กับทุกหน้าจอเดียวกัน
export function apiErrorMessage(error) {
  if (!error) return ''
  if (error.code === '23505') return 'วันนี้เช็คอินสาขานี้ไปแล้ว'
  const text = `${error.message || ''}`
  const key = Object.keys(MESSAGES).find((name) => text.includes(name))
  return key ? MESSAGES[key] : 'เกิดข้อผิดพลาด กรุณาลองอีกครั้ง'
}

export function bangkokMonth(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit' })
    .formatToParts(date)
  const get = (type) => parts.find((part) => part.type === type)?.value
  return `${get('year')}-${get('month')}`
}

function requireClient() {
  if (!supabase) throw new Error('Supabase ยังไม่ได้ตั้งค่า')
  return supabase
}

export async function fetchMyCheckins(userId) {
  const { data, error } = await requireClient()
    .from('checkins')
    .select('id, gym_id, created_at, points, bonus_points')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) throw error
  return data || []
}

export async function checkInRpc(gymId, clientId) {
  const { data, error } = await requireClient().rpc('check_in', { p_gym_id: gymId, p_client_id: clientId })
  if (error) throw error
  return data?.[0] || null
}

export async function fetchGroups() {
  const { data, error } = await requireClient()
    .from('groups')
    .select('id, name, owner_id, invite_code')
    .order('created_at', { ascending: true })
  if (error) throw error
  return data || []
}

export async function createGroup(name) {
  const { data, error } = await requireClient().rpc('create_group', { p_name: name })
  if (error) throw error
  return data
}

export async function joinGroup(code) {
  const { data, error } = await requireClient().rpc('join_group_by_code', { p_code: code })
  if (error) throw error
  return data
}

export async function rotateInvite(groupId) {
  const { data, error } = await requireClient().rpc('rotate_group_invite', { p_group_id: groupId })
  if (error) throw error
  return data
}

export async function fetchGroupLeaderboard(groupId, month) {
  const { data, error } = await requireClient()
    .rpc('get_group_leaderboard', { p_group_id: groupId, p_month: month })
  if (error) throw error
  return data || []
}
