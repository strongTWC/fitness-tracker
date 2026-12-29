// No fallback for server-side validation, permission, timeout or network errors:
// a second RPC could bypass validation or duplicate an ambiguous request.
export function isMissingRpc(error, name) {
  const message = String(error?.message ?? '')
  return error?.code === 'PGRST202' &&
    (message.includes('public.' + name + '(') || message.includes('public.' + name + ' without parameters'))
}

export async function checkInRpc(client, gymId, lat, lng, accuracy) {
  const args = { p_gym_id: gymId, p_lat: lat, p_lng: lng }
  const result = await client.rpc('check_in_v2', {
    ...args, p_accuracy_m: Number.isFinite(accuracy) ? accuracy : null,
  })
  if (isMissingRpc(result.error, 'check_in_v2')) {
    return client.rpc('check_in', args)
  }
  return result
}

export async function fairPlayStatusRpc(client) {
  const result = await client.rpc('get_fair_play_status')
  // A pre-migration deployment may only have the legacy RPCs.
  if (isMissingRpc(result.error, 'get_fair_play_status')) {
    return { data: { active: false, starts_at: null }, error: null }
  }
  return result
}

export function dailyScoreState(status, hasScoredToday) {
  if (status === true) return hasScoredToday ? 'capped' : 'eligible'
  return status === false ? 'legacy' : 'unknown'
}

export function isFreshPosition(timestamp, now = Date.now()) {
  const age = now - timestamp
  return Number.isFinite(timestamp) && Number.isFinite(age) && age >= -5000 && age <= 30000
}
