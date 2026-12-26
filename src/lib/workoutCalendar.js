import { bangkokDay, dayNumber } from './time.js'

export const CHECKIN_LIMIT = 500
const DAY_MS = 86_400_000
export const MONTH_FORMAT = new Intl.DateTimeFormat('th-TH', {
  month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok',
})
export const DAY_FORMAT = new Intl.DateTimeFormat('th-TH', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok',
})
export const TIME_FORMAT = new Intl.DateTimeFormat('th-TH', {
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Bangkok',
})
export const THAI_WEEKDAYS = [
  ['อา.', 'วันอาทิตย์'], ['จ.', 'วันจันทร์'], ['อ.', 'วันอังคาร'], ['พ.', 'วันพุธ'],
  ['พฤ.', 'วันพฤหัสบดี'], ['ศ.', 'วันศุกร์'], ['ส.', 'วันเสาร์'],
]

export const dateForDay = (day) => new Date(dayNumber(day) * DAY_MS)
const dayKey = (date) => date.toISOString().slice(0, 10)

export function moveMonth(month, step) {
  const date = dateForDay(month + '-01')
  date.setUTCMonth(date.getUTCMonth() + step)
  return dayKey(date).slice(0, 7)
}

export function monthGrid(month) {
  const start = dateForDay(month + '-01')
  const end = dateForDay(moveMonth(month, 1) + '-01')
  const daysInMonth = (end.getTime() - start.getTime()) / DAY_MS
  const leading = start.getUTCDay()
  const trailing = (7 - (leading + daysInMonth) % 7) % 7
  const days = Array.from({ length: daysInMonth }, (_, i) => month + '-' + String(i + 1).padStart(2, '0'))
  return { days, cells: [...Array(leading).fill(null), ...days, ...Array(trailing).fill(null)] }
}

export function indexCalendar(checkins, today) {
  const rows = Array.isArray(checkins) ? checkins : []
  const potentiallyCapped = rows.length >= CHECKIN_LIMIT
  const byDay = new Map()
  let unplaced = false
  let oldest = null
  for (const entry of rows) {
    const date = entry?.timestamp == null || entry.timestamp === '' ? null : new Date(entry.timestamp)
    const day = date && bangkokDay(date)
    if (!day || day > today) {
      // An invalid timestamp or future Bangkok date cannot be assigned to a date.
      unplaced = true
      continue
    }
    if (oldest === null || day < oldest) oldest = day
    if (!byDay.has(day)) byDay.set(day, [])
    byDay.get(day).push({ entry, date })
  }
  for (const entries of byDay.values()) entries.sort((a, b) => b.date - a.date)
  return { byDay, oldest, potentiallyCapped, unplaced }
}

export function dayCoverage(index, day, today) {
  if (day > today) return 'future'
  if (index.potentiallyCapped) {
    if (!index.oldest || day < index.oldest) return 'unknown'
    if (day === index.oldest) return 'partial'
  }
  return index.unplaced ? 'partial' : 'complete'
}

export function monthCounts(index, month, today) {
  let days = 0, checkins = 0, complete = 0, unknown = 0, pastDays = 0
  for (const day of monthGrid(month).days) {
    const coverage = dayCoverage(index, day, today)
    if (coverage === 'future') continue
    pastDays += 1
    const entries = index.byDay.get(day)?.length ?? 0
    days += Number(entries > 0)
    checkins += entries
    complete += Number(coverage === 'complete')
    unknown += Number(coverage === 'unknown')
  }
  if (pastDays === 0) return { days, checkins, coverage: 'future' }
  if (complete === pastDays) return { days, checkins, coverage: 'complete' }
  if (unknown === pastDays) return { days, checkins, coverage: 'unknown' }
  return { days, checkins, coverage: 'partial' }
}

export function currentStreak(index, today) {
  const asDay = (ordinal) => dayKey(new Date(ordinal * DAY_MS))
  const end = dayNumber(today)
  const todayEntries = index.byDay.has(today)
  const yesterday = asDay(end - 1)
  let cursor = todayEntries ? end : end - 1
  let uncertain = !todayEntries && dayCoverage(index, today, today) !== 'complete'
  if (!todayEntries && !index.byDay.has(yesterday)) {
    uncertain ||= dayCoverage(index, yesterday, today) !== 'complete'
    return { count: 0, exact: !uncertain }
  }
  let count = 0
  while (index.byDay.has(asDay(cursor))) { count += 1; cursor -= 1 }
  uncertain ||= dayCoverage(index, asDay(cursor), today) !== 'complete'
  return { count, exact: !uncertain }
}
