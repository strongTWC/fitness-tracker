const keyFor = (userId) => 'fitcheck-last-group-v1:' + userId

export function readLastGroup(userId) {
  if (!userId) return null
  try { return localStorage.getItem(keyFor(userId)) || null } catch { return null }
}

export function rememberGroup(userId, groupId) {
  if (!userId || !groupId) return
  try { localStorage.setItem(keyFor(userId), groupId) } catch { /* private browsing/storage disabled */ }
}

export function selectMemberGroup(groups, preferredId) {
  return groups.find(group => group.id === preferredId) ?? groups[0] ?? null
}

export function forgetGroup(userId, groupId) {
  if (!userId || !groupId) return
  try { if (localStorage.getItem(keyFor(userId)) === groupId) localStorage.removeItem(keyFor(userId)) } catch { /* storage unavailable */ }
}
