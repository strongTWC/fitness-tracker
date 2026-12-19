// ข้อมูลทั้งหมดที่แอปเก็บไว้ใน localStorage ของเบราว์เซอร์นี้
export const LOCAL_DATA_KEYS = [
  'fitcheck-checkins-v1',
  'fitcheck-challenge-players-v1',
  'fitcheck-first-three-day-bonus-v1',
  'fitcheck-monthly-gym-targets-v1',
  'fitcheck-feedback-v1',
  'fitcheck-gym-suggestions-v1',
]

function readRaw(storage, key) {
  try {
    const raw = storage.getItem(key)
    if (raw === null) return null
    try {
      return JSON.parse(raw)
    } catch {
      return raw
    }
  } catch {
    return null
  }
}

export function buildLocalBackup(storage = globalThis.localStorage) {
  const data = {}
  for (const key of LOCAL_DATA_KEYS) data[key] = readRaw(storage, key)
  return {
    app: 'fitcheck',
    backupVersion: 1,
    exportedAt: new Date().toISOString(),
    data,
  }
}

export function downloadLocalBackup() {
  const backup = buildLocalBackup()
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const stamp = backup.exportedAt.slice(0, 10)
  const link = document.createElement('a')
  link.href = url
  link.download = `fitcheck-backup-${stamp}.json`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
