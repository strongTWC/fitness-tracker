import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react'
import { bangkokDay } from '../lib/time.js'
import {
  currentStreak, dateForDay, dayCoverage, indexCalendar, monthCounts, monthGrid, moveMonth,
  DAY_FORMAT, MONTH_FORMAT, THAI_WEEKDAYS, TIME_FORMAT,
} from '../lib/workoutCalendar.js'
import '../workout-calendar.css'

const wholeCount = (count, coverage) => {
  if (coverage === 'complete') return String(count)
  return count > 0 ? '≥ ' + count : '—'
}
const coverageText = {
  unknown: 'ไม่มีข้อมูลที่โหลดไว้สำหรับวันนี้',
  partial: 'ข้อมูลของวันนี้อาจไม่ครบ',
  future: 'ยังไม่ถึงวันนี้',
}

function useBangkokToday() {
  const [today, setToday] = useState(() => bangkokDay())
  useEffect(() => {
    const refresh = () => setToday(bangkokDay())
    const interval = window.setInterval(refresh, 30_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return today
}

export default function WorkoutCalendar({ checkins, historyStatus, ready, signedIn }) {
  const titleId = useId()
  const detailRef = useRef(null)
  const today = useBangkokToday()
  const [selected, setSelected] = useState(null)
  const selectedDay = selected ?? today
  const month = selectedDay.slice(0, 7)
  const monthName = MONTH_FORMAT.format(dateForDay(month + '-01'))
  const todayMonth = today.slice(0, 7)
  const showHistory = ready && signedIn && historyStatus === 'ready'
  const index = useMemo(() => showHistory ? indexCalendar(checkins, today) : null, [showHistory, checkins, today])
  const notice = !ready ? 'กำลังตรวจสอบการเข้าสู่ระบบ…'
    : !signedIn ? 'เข้าสู่ระบบเพื่อดูปฏิทินการเช็คอินของคุณ'
      : historyStatus === 'error' ? 'โหลดประวัติการเช็คอินไม่สำเร็จ'
        : 'กำลังโหลดประวัติการเช็คอิน…'

  const chooseDay = (day) => {
    setSelected(day)
    requestAnimationFrame(() => {
      const panel = detailRef.current
      if (!panel) return
      const bottom = panel.getBoundingClientRect().bottom
      const available = window.innerHeight - (window.innerWidth < 768 ? 82 : 16)
      if (bottom > available) panel.scrollIntoView({ block: 'end', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    })
  }

  const shift = (step) => {
    const target = moveMonth(month, step)
    setSelected(target === todayMonth ? null : target + '-01')
  }

  if (!index) return (
    <section className="fit-workout-calendar" aria-labelledby={titleId}>
      <header className="fwc-intro"><h2 id={titleId}>ปฏิทินออกกำลังกาย</h2></header>
      <p className="fwc-state" role={ready && signedIn && historyStatus === 'error' ? 'alert' : 'status'}>{notice}</p>
    </section>
  )

  const totals = monthCounts(index, month, today)
  const streak = currentStreak(index, today)
  const coverage = dayCoverage(index, selectedDay, today)
  const selectedEntries = index.byDay.get(selectedDay) ?? []
  const selectedNotice = coverageText[coverage] || (!selectedEntries.length ? 'ไม่มีการเช็คอินในวันนี้' : null)
  const incomplete = totals.coverage === 'unknown' || totals.coverage === 'partial'

  return (
    <section className="fit-workout-calendar" aria-labelledby={titleId}>
      <header className="fwc-intro">
        <div><span className="fwc-kicker"><CalendarDays size={14} aria-hidden="true" /> WORKOUT CALENDAR</span><h2 id={titleId}>ปฏิทินออกกำลังกาย</h2></div>
        {selected !== null && <button className="fwc-today-button" type="button" onClick={() => setSelected(null)}>วันนี้</button>}
      </header>

      <dl className="fwc-summary" aria-label="สรุปกิจกรรม">
        <div><dt>วันที่เข้ายิม</dt><dd>{wholeCount(totals.days, totals.coverage)}</dd></div>
        <div><dt>เช็คอิน</dt><dd>{wholeCount(totals.checkins, totals.coverage)}</dd></div>
        <div><dt>สตรีคปัจจุบัน</dt><dd>{wholeCount(streak.count, streak.exact ? 'complete' : 'partial')} <small>{streak.exact || streak.count > 0 ? 'วัน' : ''}</small></dd></div>
      </dl>
      <p className="fwc-caption">ยอดรวมอิงเดือนที่แสดง · สตรีคนับวันต่อเนื่องถึงวันนี้หรือเมื่อวาน ตามเวลาไทย</p>
      {incomplete && <p className="fwc-warning" role="status">{index.potentiallyCapped
        ? 'โหลดล่าสุดสูงสุด 500 รายการ ประวัติช่วงต้นอาจไม่ครบ'
        : 'บางรายการไม่มีวันที่ที่ใช้ได้ ยอดที่แสดงอาจไม่ครบ'}</p>}
      {!index.byDay.size && !index.unplaced && <p className="fwc-state" role="status">ยังไม่มีประวัติการเช็คอิน</p>}

      <div className="fwc-month-bar">
        <button type="button" aria-label="เดือนก่อนหน้า" onClick={() => shift(-1)}><ChevronLeft size={20} aria-hidden="true" /></button>
        <h3 aria-live="polite">{monthName}</h3>
        <button type="button" aria-label="เดือนถัดไป" disabled={month >= todayMonth} onClick={() => shift(1)}><ChevronRight size={20} aria-hidden="true" /></button>
      </div>
      <div className="fwc-weekdays" aria-hidden="true">{THAI_WEEKDAYS.map(([short, full]) => <span key={full}>{short}</span>)}</div>
      <div className="fwc-month-grid" role="group" aria-label={'เลือกวันที่ในเดือน' + monthName}>
        {monthGrid(month).cells.map((day, position) => {
          if (!day) return <span key={'spacer-' + position} aria-hidden="true" />
          const count = index.byDay.get(day)?.length ?? 0
          const state = dayCoverage(index, day, today)
          const label = [DAY_FORMAT.format(dateForDay(day)), count > 0 ? 'มีการเช็คอิน' : null, coverageText[state]].filter(Boolean).join(', ')
          return <button key={day} type="button" className="fwc-day" aria-label={label} data-day={day}
            aria-current={day === today ? 'date' : undefined} aria-pressed={selectedDay === day}
            data-coverage={state} data-active={count > 0 ? 'true' : undefined} onClick={() => chooseDay(day)}>
            <span>{Number(day.slice(8, 10))}</span><i className="fwc-marker" aria-hidden="true" />
          </button>
        })}
      </div>
      <div className="fwc-legend" aria-hidden="true">
        <span><i className="fwc-legend-active" />เช็คอินแล้ว</span><span><i className="fwc-legend-today" />วันนี้</span><span><i className="fwc-legend-selected" />วันที่เลือก</span>
        {incomplete && <span><i className="fwc-legend-unknown" />ข้อมูลไม่ครบ</span>}
      </div>

      <div className="fwc-detail" ref={detailRef}>
        <h3 aria-live="polite">{DAY_FORMAT.format(dateForDay(selectedDay))}</h3>
        {selectedNotice && <p role="status">{selectedNotice}</p>}
        {selectedEntries.length > 0 && <ul className="fwc-checkin-list">
          {selectedEntries.map(({ entry, date }, position) => (
            <li key={entry.id ?? date.toISOString() + '-' + position}>
              <b>{entry.gymName || entry.gymId || 'ไม่ระบุสาขา'}</b>
              <time dateTime={date.toISOString()}>{TIME_FORMAT.format(date)} น.</time>
              {Number.isFinite(entry.points) && Number.isFinite(entry.bonusPoints) && <strong className="fwc-points">+{entry.points + entry.bonusPoints} PTS</strong>}
            </li>
          ))}
        </ul>}
      </div>
    </section>
  )
}
