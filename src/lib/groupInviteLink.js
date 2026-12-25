// Keep the existing server-issued code; only its transport changes.
// A fragment is not sent in HTTP requests or referrer headers.
const STORAGE_KEY = 'fitcheck-pending-group-invite-v1'
const PENDING_TTL_MS = 30 * 60 * 1000
const RAW_CODE = /^[0-9A-F]{16}$/i
const DASHED_CODE = /^(?:[0-9A-F]{4}-){3}[0-9A-F]{4}$/i

function normalizeCode(value) {
  if (typeof value !== 'string' || !(RAW_CODE.test(value) || DASHED_CODE.test(value))) return null
  return value.replaceAll('-', '').toUpperCase()
}

export function buildInviteLink(code, origin = window.location.origin, base = import.meta.env.BASE_URL) {
  const normalized = normalizeCode(code)
  if (!normalized) return null
  const url = new URL(base, origin)
  url.hash = 'join=' + normalized
  return url.href
}

export function parseInviteHash(hash) {
  if (!hash.startsWith('#join=')) return null
  const code = normalizeCode(hash.slice(6))
  return code ? { code } : { invalid: true }
}

export function clearPendingInvite(browser = window) {
  try { browser.sessionStorage.removeItem(STORAGE_KEY) } catch { /* storage unavailable */ }
}

// Capture only our own fragment; never touch OAuth callback fragments.
// Session storage supports the existing same-tab Google sign-in redirect.
export function captureInviteLink(browser = window, now = Date.now()) {
  const parsed = parseInviteHash(browser.location.hash)
  if (parsed) {
    clearPendingInvite(browser)
    try {
      if (parsed.code) browser.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ code: parsed.code, until: now + PENDING_TTL_MS }))
    } catch { /* still works in memory if storage is unavailable */ }
    try {
      browser.history.replaceState(browser.history.state, '', browser.location.pathname + browser.location.search)
    } catch { /* browser may restrict history changes */ }
    return parsed
  }
  try {
    const saved = JSON.parse(browser.sessionStorage.getItem(STORAGE_KEY) || 'null')
    const code = normalizeCode(saved?.code)
    if (code && Number.isFinite(saved.until) && saved.until > now && saved.until <= now + PENDING_TTL_MS) return { code }
  } catch { /* invalid or unavailable browser storage */ }
  clearPendingInvite(browser)
  return null
}
