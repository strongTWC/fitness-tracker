// วัน/เดือนตามเวลาไทย (Asia/Bangkok) ให้ตรงกับที่ server ใช้นับเช็คอินและ leaderboard
const TIME_ZONE = 'Asia/Bangkok'
const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
})

// "YYYY-MM-DD" ตามเวลาไทย คืน null ถ้าเวลาไม่ถูกต้อง
export function bangkokDay(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : dayFormatter.format(date)
}

// "YYYY-MM" ตามเวลาไทย (รูปแบบเดียวกับพารามิเตอร์ p_month ของ get_group_leaderboard)
export function bangkokMonth(value = new Date()) {
  return bangkokDay(value)?.slice(0, 7) ?? null
}

// จำนวนวันนับจาก epoch ของ "YYYY-MM-DD" ใช้เทียบว่าห่างกันกี่วัน
export function dayNumber(dayKey) {
  const [year, month, day] = dayKey.split('-').map(Number)
  return Date.UTC(year, month - 1, day) / 86400000
}
