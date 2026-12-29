import { supabase, supabaseConfigured } from './supabase'
import transitCandidates from '../data/gym-transit-candidates.json'
import { checkInRpc, fairPlayStatusRpc } from './fairPlay.js'

// ข้อความ error จาก RPC ใน supabase/migrations/0004_ai_data_foundation.sql (ตรวจจาก error.message)
const ERROR_MESSAGES = {
  not_authenticated: 'กรุณาเข้าสู่ระบบก่อน',
  too_far: 'คุณอยู่ไกลจากสาขานี้เกินไป เข้าใกล้สาขาแล้วลองอีกครั้ง',
  already_checked_in: 'วันนี้คุณเช็คอินที่สาขานี้ไปแล้ว',
  gym_not_found: 'ไม่พบสาขานี้ในระบบ',
  invalid_location: 'ตำแหน่งที่ได้รับไม่ถูกต้อง กรุณาลองอีกครั้ง',
  weak_location_accuracy: 'ตำแหน่งไม่แม่นยำ กรุณาเปิด Precise Location (ตำแหน่งที่แม่นยำ) แล้วลองใหม่',
  client_update_required: 'กรุณาอัปเดตหรือรีเฟรชหน้า FitCheck เพื่อใช้ระบบเช็คอินล่าสุด',
  config_missing: 'ระบบเช็คอินยังไม่พร้อมใช้งาน กรุณาลองใหม่ภายหลัง',
  invalid_name: 'ชื่อกลุ่มต้องมี 1–40 ตัวอักษร',
  group_limit_reached: 'คุณสร้างกลุ่มครบจำนวนสูงสุดแล้ว',
  group_confirmation_mismatch: 'ชื่อกลุ่มเปลี่ยนแล้วหรือไม่ตรง กรุณาโหลดกลุ่มใหม่และยืนยันอีกครั้ง',
  owner_cannot_leave: 'เจ้าของกลุ่มออกจากกลุ่มไม่ได้',
  not_owner: 'เฉพาะเจ้าของกลุ่มเท่านั้นที่ทำรายการนี้ได้',
  not_a_member: 'คุณไม่ได้เป็นสมาชิกของกลุ่มนี้',
  invalid_month: 'รูปแบบเดือนไม่ถูกต้อง',
  rate_limited: 'ลองใส่รหัสเชิญหลายครั้งเกินไป กรุณารอสักครู่ (ประมาณ 1 ชั่วโมง) แล้วลองใหม่',
  invalid_code: 'รหัสเชิญไม่ถูกต้องหรือหมดอายุแล้ว',
  not_configured: 'ยังไม่ได้ตั้งค่าบริการออนไลน์ของแอป',
}
const FALLBACK_MESSAGE = 'เชื่อมต่อไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง'

function toError(raw) {
  const text = String(raw?.message ?? raw ?? '')
  const key = Object.keys(ERROR_MESSAGES).find((name) => text.includes(name)) ?? null
  return { key, message: key ? ERROR_MESSAGES[key] : FALLBACK_MESSAGE }
}

function notConfigured() {
  return { data: null, error: toError('not_configured') }
}

// ทุกฟังก์ชันคืน { data, error } โดย error เป็น null หรือ { key, message } (message เป็นภาษาไทยพร้อมแสดง)
async function call(run) {
  if (!supabase) return notConfigured()
  try {
    const { data, error } = await run(supabase)
    return error ? { data: null, error: toError(error) } : { data, error: null }
  } catch (thrown) {
    return { data: null, error: toError(thrown) }
  }
}

export { supabaseConfigured }

export function fetchMyCheckins() {
  return call(async (client) => {
    const { data, error } = await client
      .from('checkins')
      .select('id, gym_id, created_at, points, bonus_points')
      .order('created_at', { ascending: false })
      .limit(500)
    if (error) return { error }
    return {
      data: data.map((row) => ({
        id: row.id,
        gymId: row.gym_id,
        timestamp: row.created_at,
        points: Number(row.points) || 0,
        bonusPoints: Number(row.bonus_points) || 0,
      })),
    }
  })
}

// Query only the requested transit branches using the existing authenticated read policy.
export function fetchTransitGyms() {
  return call(client => client.from('gyms')
    .select('id, name, brand, address, lat, lng, active')
    .in('id', transitCandidates.map(gym => gym.id))
    .eq('active', true))
}

export function fetchMyGroups() {
  return call((client) => client
    .from('groups')
    .select('id, name, owner_id')
    .order('created_at', { ascending: true }))
}

export function checkInAt(gymId, lat, lng, accuracy) {
  return call((client) => checkInRpc(client, gymId, lat, lng, accuracy))
}

export function fetchFairPlayStatus() {
  return call(fairPlayStatusRpc)
}

export function createGroup(name) {
  return call((client) => client.rpc('create_group', { p_name: name }))
}

export function rotateGroupInvite(groupId) {
  return call((client) => client.rpc('rotate_group_invite', { p_group_id: groupId }))
}

// รหัสผิด/หมดอายุ: server คืน group_id เป็น null (ไม่ raise) จึงแปลงเป็น error ที่นี่
export async function joinGroupByCode(code) {
  const result = await call((client) => client.rpc('join_group_by_code', { p_code: code }))
  if (result.error) return result
  if (!result.data?.group_id) return { data: null, error: toError('invalid_code') }
  return result
}

export function getGroupLeaderboard(groupId, month) {
  return call((client) => client.rpc('get_group_leaderboard', { p_group_id: groupId, p_month: month }))
}

// รหัสเชิญดิบมี 16 ตัว แสดงเป็น XXXX-XXXX-XXXX-XXXX ให้อ่านง่าย (server ตัดขีดทิ้งตอนตรวจ)
export function formatInviteCode(code) {
  return String(code ?? '').replace(/(.{4})(?=.)/g, '$1-')
}

// Availability is false when the additive migration has not been deployed.
export function groupManagementAvailable() {
  return call(client => client.rpc('group_management_available'))
}
export function renameGroup(groupId, name) {
  return call(client => client.rpc('rename_group', { p_group_id: groupId, p_name: name }))
}
export function deleteGroup(groupId, confirmation) {
  return call(client => client.rpc('delete_group', { p_group_id: groupId, p_confirmation: confirmation }))
}
export function leaveGroup(groupId) {
  return call(client => client.rpc('leave_group', { p_group_id: groupId }))
}
