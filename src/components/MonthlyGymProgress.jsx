import { useEffect, useState } from 'react'
import { CalendarDays, Pencil } from 'lucide-react'
import '../monthly-progress.css'

export const MONTHLY_TARGETS_KEY = 'fitcheck-monthly-gym-targets-v1'
const PRESETS = [8, 12, 16, 20]
const TIME_ZONE = 'Asia/Bangkok'
const dayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
const monthFormatter = new Intl.DateTimeFormat('th-TH', { timeZone: TIME_ZONE, month: 'long', year: 'numeric' })

// "YYYY-MM-DD" in Bangkok time. Returns null for invalid timestamps.
function bangkokDay(value) {
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : dayFormatter.format(date)
}

function daysInMonth(monthKey) {
  const [year, month] = monthKey.split('-').map(Number)
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

// Target for the current Bangkok month (0 when not set). Used by Home's activity ring.
export function currentMonthTarget() {
  const monthKey = bangkokDay(new Date()).slice(0, 7)
  return Math.min(Number(readTargets()[monthKey]) || 0, daysInMonth(monthKey))
}

function readTargets() {
  try {
    const value = JSON.parse(localStorage.getItem(MONTHLY_TARGETS_KEY) || 'null')
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  } catch {
    return {}
  }
}

export default function MonthlyGymProgress({ checkins = [], onChange }) {
  const now = new Date()
  const todayKey = bangkokDay(now)
  const monthKey = todayKey.slice(0, 7)
  const totalDays = daysInMonth(monthKey)
  const dayOfMonth = Number(todayKey.slice(8, 10))
  const daysLeft = totalDays - dayOfMonth + 1 // รวมวันนี้

  const [targets, setTargets] = useState(readTargets)
  const [editing, setEditing] = useState(false)
  const [custom, setCustom] = useState('')
  const [error, setError] = useState('')
  const [shown, setShown] = useState(0)

  // Unique Bangkok days with at least one check-in this month. Several check-ins on one day count once.
  const doneSet = new Set()
  for (const entry of checkins) {
    const key = bangkokDay(entry.timestamp)
    if (key && key.startsWith(monthKey)) doneSet.add(key)
  }
  const done = doneSet.size

  const target = Math.min(Number(targets[monthKey]) || 0, totalDays)
  const hasTarget = target > 0
  const pct = hasTarget ? Math.min(100, (done / target) * 100) : 0
  const needed = hasTarget ? Math.max(0, target - done) : 0

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce) { setShown(pct); return undefined }
    let raf
    const start = performance.now()
    const tick = (time) => {
      const t = Math.min(1, (time - start) / 900)
      setShown(pct * (1 - Math.pow(1 - t, 3)))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [pct])

  function saveTarget(value) {
    const next = { ...targets, [monthKey]: value } // เก็บประวัติเป้าของทุกเดือน
    setTargets(next)
    setError('')
    setEditing(false)
    try {
      localStorage.setItem(MONTHLY_TARGETS_KEY, JSON.stringify(next))
      onChange?.()
    } catch {
      setError('บันทึกเป้าหมายในเบราว์เซอร์ไม่ได้')
    }
  }

  function submitCustom(event) {
    event.preventDefault()
    const value = Math.round(Number(custom))
    if (!custom.trim() || !Number.isFinite(value) || value < 1) {
      setError('ใส่จำนวนวันตั้งแต่ 1 ขึ้นไป')
      return
    }
    saveTarget(Math.min(value, totalDays))
    setCustom('')
  }

  const showEditor = editing || !hasTarget

  return (
    <section className="mgp-card" aria-labelledby="mgp-title">
      <header className="mgp-head">
        <div>
          <span className="mgp-eyebrow"><CalendarDays size={13} aria-hidden="true" /> MONTHLY GYM PROGRESS</span>
          <h2 id="mgp-title">เป้าหมายยิมเดือนนี้</h2>
        </div>
        <span className="mgp-chip">{monthFormatter.format(now)}</span>
      </header>

      {showEditor ? (
        <div className="mgp-editor">
          <p className="mgp-hint">
            {hasTarget ? 'แก้ไขเป้าหมายเดือนนี้' : 'ตั้งเป้าว่าเดือนนี้จะไปยิมกี่วัน'} (สูงสุด {totalDays} วัน)
          </p>
          <div className="mgp-presets">
            {PRESETS.map((value) => (
              <button
                key={value}
                type="button"
                className={target === value ? 'active' : ''}
                onClick={() => saveTarget(Math.min(value, totalDays))}
              >
                {value} วัน
              </button>
            ))}
          </div>
          <form className="mgp-custom" onSubmit={submitCustom}>
            <label htmlFor="mgp-custom-input">กำหนดเอง</label>
            <input
              id="mgp-custom-input"
              type="number"
              inputMode="numeric"
              min="1"
              max={totalDays}
              value={custom}
              onChange={(event) => { setCustom(event.target.value); setError('') }}
              placeholder="เช่น 10"
            />
            <button type="submit">บันทึก</button>
            {hasTarget && <button type="button" className="mgp-cancel" onClick={() => { setEditing(false); setError('') }}>ยกเลิก</button>}
          </form>
          {error && <p className="mgp-error" role="alert">{error}</p>}
        </div>
      ) : (
        <>
          <div className="mgp-value">
            <span className="mgp-percent">{Math.round(shown)}</span>
            <span className="mgp-unit">%</span>
          </div>
          <div
            className="mgp-track"
            role="progressbar"
            aria-label="ความคืบหน้าเป้าหมายยิมเดือนนี้"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(pct)}
          >
            <div className="mgp-fill" style={{ width: `${shown}%` }} />
          </div>
          <div className="mgp-foot">
            <div className="mgp-count">
              <span>{done} of {target} วัน</span>
              <small>
                {done >= target
                  ? 'ครบเป้าแล้วเดือนนี้'
                  : `ต้องไปอีก ${needed} วัน · เหลือ ${daysLeft} วันในเดือนนี้`}
              </small>
            </div>
            <button type="button" className="mgp-edit" onClick={() => { setEditing(true); setError('') }}>
              <Pencil size={12} aria-hidden="true" /> แก้เป้า
            </button>
          </div>
          {done < target && needed > daysLeft && (
            <p className="mgp-warn">เดือนนี้เหลือวันไม่พอสำหรับเป้าที่ตั้งไว้แล้ว</p>
          )}
        </>
      )}
    </section>
  )
}
