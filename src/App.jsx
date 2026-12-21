import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity, Check, ChevronDown, Clock3, Dumbbell, Flame,
  LocateFixed, MapPin, Search, UserRound, X,
} from 'lucide-react'
import TopThreeChallenge from './components/TopThreeChallenge'
import { TabBar } from './components/ui/tab-bar'
import { useProfile } from './lib/ProfileProvider.jsx'
import MonthlyGymProgress, { currentMonthTarget } from './components/MonthlyGymProgress'
import fitcheckLogo from './assets/fitcheck-logo.png'
import Guide from './Guide'
import './geolocation.css'
import './gym-filters.css'
import './gym-combobox.css'
import './challenge-home.css'
import './home-final.css'
import './home-layout.css'
import './checkin-confirmation.css'
import './local-backup.css'
import { downloadLocalBackup } from './lib/localBackup'
import AccountPanel from './components/AccountPanel'
import GroupPanel from './components/GroupPanel'
import { apiErrorMessage, bangkokMonth, checkInRpc, fetchGroupLeaderboard, fetchGroups, fetchMyCheckins } from './lib/api'
import { avatarPublicUrl } from './lib/profile'
import './home-light.css'
import './tab-bar-host.css'

const FEEDBACK_KEY = 'fitcheck-feedback-v1'
const SUGGESTIONS_KEY = 'fitcheck-gym-suggestions-v1'
const LEADERBOARD_POLL_MS = 45000

const gyms = [
  { id: 'ff-centralworld', name: 'Fitness First — CentralWorld', brand: 'Fitness First', address: 'ชั้น 3 CentralWorld, ราชประสงค์', lat: 13.7466, lng: 100.5393 },
  { id: 'ff-siam', name: 'Fitness First — Siam Paragon', brand: 'Fitness First', address: 'ชั้น 3 Siam Paragon, ปทุมวัน', lat: 13.7466, lng: 100.5347 },
  { id: 'ff-emquartier', name: 'Fitness First — The EmQuartier', brand: 'Fitness First', address: 'ชั้น 3 The EmQuartier, พร้อมพงษ์', lat: 13.7318, lng: 100.5697 },
  { id: 'ff-qhouse', name: 'Fitness First — Q House Lumpini', brand: 'Fitness First', address: 'Q House Lumpini, ถนนสาทรใต้', lat: 13.7259, lng: 100.5412 },
  { id: 'jetts-siam', name: 'Jetts 24 Hour Fitness — Siam Square One', brand: 'Jetts', address: 'ชั้น 5 Siam Square One, ปทุมวัน', lat: 13.7445, lng: 100.5345 },
  { id: 'jetts-silom', name: 'Jetts 24 Hour Fitness — Silom Complex', brand: 'Jetts', address: 'ชั้น 4 Silom Complex, สีลม', lat: 13.7291, lng: 100.5341 },
  { id: 'jetts-rama9', name: 'Jetts 24 Hour Fitness — Central Rama 9', brand: 'Jetts', address: 'ชั้น 6 Central Rama 9, พระราม 9', lat: 13.7586, lng: 100.5662 },
  { id: 'jetts-ratchada', name: 'Jetts 24 Hour Fitness — The Street Ratchada', brand: 'Jetts', address: 'ชั้น 2 The Street Ratchada, รัชดาภิเษก', lat: 13.7692, lng: 100.5748 },
]

const navItems = [
  { id: 'home', label: 'เช็คอิน', icon: MapPin },
  { id: 'activity', label: 'กิจกรรม', icon: Activity },
  { id: 'guide', label: 'Gym Guide', icon: Dumbbell },
  { id: 'profile', label: 'โปรไฟล์', icon: UserRound },
]

const mobileTabs = navItems.map(({ id, label, icon: Icon }) => ({ id, label, icon: <Icon size={24} /> }))

const popularGyms = [gyms[0], gyms[1], gyms[4]]

function readArray(key, fallback = []) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null')
    return Array.isArray(value) ? value : fallback
  } catch {
    return fallback
  }
}

// แถวจากตาราง checkins (หรือผลของ RPC check_in) มาเป็นรูปแบบที่หน้าจอใช้
function toEntry(row) {
  const gym = gyms.find((item) => item.id === row.gym_id)
  return {
    id: row.id ?? row.checkin_id,
    gymId: row.gym_id,
    gymName: gym?.name || row.gym_id,
    timestamp: row.created_at,
    distance: 'ไม่ได้ระบุ',
    points: row.points,
    bonusPoints: row.bonus_points,
  }
}

function distanceBetween(lat1, lng1, lat2, lng2) {
  const radians = (value) => value * Math.PI / 180
  const dLat = radians(lat2 - lat1)
  const dLng = radians(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function formatDistance(km) {
  return km < 1 ? `${Math.round(km * 1000)} ม.` : `${km.toFixed(1)} กม.`
}

function getCombo(entries) {
  const days = [...new Set(entries.map((entry) => new Date(entry.timestamp).toDateString()))]
    .sort((a, b) => new Date(b) - new Date(a))
  if (!days.length) return 0

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const latest = new Date(days[0])
  latest.setHours(0, 0, 0, 0)
  if ((today - latest) / 86400000 > 1) return 0

  let streak = 1
  let previous = latest
  for (const day of days.slice(1)) {
    const date = new Date(day)
    date.setHours(0, 0, 0, 0)
    if ((previous - date) / 86400000 !== 1) break
    streak += 1
    previous = date
  }
  return streak
}

function greetingNow() {
  const hour = new Date().getHours()
  if (hour < 12) return 'สวัสดีตอนเช้า'
  if (hour < 17) return 'สวัสดีตอนบ่าย'
  return 'สวัสดีตอนเย็น'
}

function MyAvatar({ className = 'fit-avatar' }) {
  const { avatarUrl } = useProfile()
  return avatarUrl
    ? <img src={avatarUrl} alt="" className={className} />
    : <span className={`${className} fit-avatar-initial`}>T</span>
}

function App() {
  const [view, setView] = useState('home')
  const { user, ready, displayName } = useProfile()
  // ประวัติเช็คอินและกลุ่มอยู่ใน Supabase ไม่มีการเก็บใน localStorage แล้ว
  const [checkins, setCheckins] = useState([])
  const [checkinStatus, setCheckinStatus] = useState('idle')
  const [checkinError, setCheckinError] = useState('')
  const [checkingIn, setCheckingIn] = useState(false)
  const [groups, setGroups] = useState([])
  const [groupStatus, setGroupStatus] = useState('idle')
  const [groupError, setGroupError] = useState('')
  const [activeGroupId, setActiveGroupId] = useState(null)
  const [board, setBoard] = useState({ status: 'idle', rows: [], error: '' })
  const [boardVersion, setBoardVersion] = useState(0)
  const [selectedGymId, setSelectedGymId] = useState(null)
  const [gymListOpen, setGymListOpen] = useState(false)
  const [confirmGym, setConfirmGym] = useState(null)
  const [search, setSearch] = useState('')
  const [brand, setBrand] = useState('ทั้งหมด')
  const [position, setPosition] = useState(null)
  const [locating, setLocating] = useState(false)
  const [notice, setNotice] = useState('')
  const [footerModal, setFooterModal] = useState(null)
  const [formNotice, setFormNotice] = useState('')
  const [activeIndex, setActiveIndex] = useState(-1)
  const [, setTargetVersion] = useState(0) // re-render when the monthly target changes
  const gymComboRef = useRef(null)
  const gymInputRef = useRef(null)

  const loadCheckins = useCallback(async () => {
    if (!user) {
      setCheckins([])
      setCheckinStatus('idle')
      return
    }
    setCheckinStatus('loading')
    try {
      const rows = await fetchMyCheckins(user.id)
      setCheckins(rows.map(toEntry))
      setCheckinStatus('ready')
      setCheckinError('')
    } catch (err) {
      setCheckinStatus('error')
      setCheckinError(apiErrorMessage(err))
    }
  }, [user])

  const loadGroups = useCallback(async () => {
    if (!user) {
      setGroups([])
      setActiveGroupId(null)
      setGroupStatus('idle')
      return
    }
    setGroupStatus('loading')
    try {
      const rows = await fetchGroups()
      setGroups(rows)
      setGroupStatus('ready')
      setGroupError('')
      // คงกลุ่มที่เลือกไว้ถ้ายังอยู่ ไม่อย่างนั้นเลือกกลุ่มแรก
      setActiveGroupId((current) => (rows.some((group) => group.id === current) ? current : rows[0]?.id ?? null))
    } catch (err) {
      setGroupStatus('error')
      setGroupError(apiErrorMessage(err))
    }
  }, [user])

  useEffect(() => {
    if (ready) loadCheckins()
  }, [ready, loadCheckins])

  useEffect(() => {
    if (ready) loadGroups()
  }, [ready, loadGroups])

  // กระดานกลุ่ม: โหลดทันที แล้ว poll ทุก 45 วินาที หยุดเมื่อแท็บไม่ได้แสดงผล
  useEffect(() => {
    if (!user || !activeGroupId) {
      setBoard({ status: 'idle', rows: [], error: '' })
      return undefined
    }
    let active = true
    let timer = null

    async function refresh() {
      if (document.visibilityState === 'hidden') return
      try {
        const rows = await fetchGroupLeaderboard(activeGroupId, bangkokMonth())
        if (active) setBoard({ status: 'ready', rows, error: '' })
      } catch (err) {
        if (active) setBoard((previous) => ({ ...previous, status: 'error', error: apiErrorMessage(err) }))
      }
    }
    function start() {
      clearInterval(timer)
      setBoard((previous) => (previous.rows.length ? previous : { ...previous, status: 'loading' }))
      refresh()
      timer = setInterval(refresh, LEADERBOARD_POLL_MS)
    }
    function stop() {
      clearInterval(timer)
      timer = null
    }
    function onVisibilityChange() {
      if (document.visibilityState === 'hidden') stop()
      else start()
    }

    if (document.visibilityState !== 'hidden') start()
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      active = false
      stop()
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [user, activeGroupId, boardVersion])

  const selectedGym = gyms.find((gym) => gym.id === selectedGymId) || null
  const combo = getCombo(checkins)
  const monthlyEntries = checkins.filter((entry) => {
    const date = new Date(entry.timestamp)
    const now = new Date()
    return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear()
  })
  const monthlyPoints = monthlyEntries.reduce((sum, entry) => sum + (Number(entry.points) || 0), 0)
  const monthDays = new Set(monthlyEntries.map((entry) => new Date(entry.timestamp).toDateString())).size
  const monthTarget = currentMonthTarget()
  // กระดานจากฐานข้อมูล เฉพาะสมาชิกของกลุ่มที่เลือก
  const rankedPlayers = board.rows.map((row) => ({
    id: row.member_id,
    name: row.display_name || 'ผู้เล่น',
    gym: '',
    pts: Number(row.points) || 0,
    avatarUrl: avatarPublicUrl(row.avatar_path) || undefined,
    isMe: row.member_id === user?.id,
  }))
  const monthRingPct = monthTarget ? Math.min(100, (monthDays / monthTarget) * 100) : 0

  const recentGyms = useMemo(() => {
    const seen = new Set()
    const recent = [...checkins]
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      .map((entry) => gyms.find((gym) => gym.id === entry.gymId) || gyms.find((gym) => gym.name === entry.gymName))
      .filter((gym) => {
        if (!gym || seen.has(gym.id)) return false
        seen.add(gym.id)
        return true
      })
      .slice(0, 3)
    return recent.length ? recent : popularGyms
  }, [checkins])

  const filteredGyms = useMemo(() => gyms
    .filter((gym) => (brand === 'ทั้งหมด' || gym.brand === brand)
      && `${gym.name} ${gym.address}`.toLowerCase().includes(search.trim().toLowerCase()))
    .map((gym) => ({
      ...gym,
      distance: position ? distanceBetween(position.lat, position.lng, gym.lat, gym.lng) : null,
    }))
    .sort((a, b) => position ? a.distance - b.distance : 0), [brand, position, search])

  // Recent gyms first (in recency order), then every other gym that matches.
  const recentVisible = recentGyms
    .map((gym) => filteredGyms.find((item) => item.id === gym.id))
    .filter(Boolean)
  const recentIds = new Set(recentVisible.map((gym) => gym.id))
  const otherVisible = filteredGyms.filter((gym) => !recentIds.has(gym.id))
  const options = [...recentVisible, ...otherVisible]

  function openPicker() {
    if (gymListOpen) return
    setSearch('')
    setActiveIndex(-1)
    setGymListOpen(true)
  }

  function closePicker() {
    setGymListOpen(false)
    setSearch('')
    setActiveIndex(-1)
  }

  function selectGym(gym) {
    setSelectedGymId(gym.id)
    closePicker()
    setNotice('')
  }

  function onGymKeyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!gymListOpen) { openPicker(); return }
      if (!options.length) return
      setActiveIndex((index) => {
        if (event.key === 'ArrowDown') return (index + 1) % options.length
        return index <= 0 ? options.length - 1 : index - 1
      })
    } else if (event.key === 'Enter') {
      if (gymListOpen && options[activeIndex]) {
        event.preventDefault()
        selectGym(options[activeIndex])
      }
    } else if (event.key === 'Escape') {
      if (gymListOpen) {
        event.preventDefault()
        closePicker()
      }
    } else if (event.key === 'Tab') {
      closePicker()
    }
  }

  useEffect(() => {
    if (!gymListOpen) return
    function handlePointerDown(event) {
      if (!gymComboRef.current?.contains(event.target)) closePicker()
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [gymListOpen])

  useEffect(() => {
    if (activeIndex < 0 || !options[activeIndex]) return
    document.getElementById(`gym-option-${options[activeIndex].id}`)?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  function locateMe() {
    if (!navigator.geolocation || !window.isSecureContext) {
      setNotice('ต้องเปิดผ่าน HTTPS และอนุญาต Location เพื่อค้นหาสาขาใกล้คุณ')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setPosition({ lat: coords.latitude, lng: coords.longitude })
      setLocating(false)
      setNotice('อัปเดตตำแหน่งแล้ว')
    }, () => {
      setLocating(false)
      setNotice('ค้นหาตำแหน่งไม่สำเร็จ กรุณาตรวจสอบการอนุญาต Location')
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 })
  }

  // คะแนนและเวลาคิดใน RPC check_in ฝั่งฐานข้อมูล หน้าจอแค่แสดงผลลัพธ์
  async function checkIn(gym) {
    if (!gym || checkingIn) return
    if (!user) {
      setConfirmGym(null)
      setNotice('เข้าสู่ระบบด้วย Google ก่อนเช็คอิน')
      return
    }
    const distance = position
      ? formatDistance(distanceBetween(position.lat, position.lng, gym.lat, gym.lng))
      : 'ไม่ได้ระบุ'
    setCheckingIn(true)
    try {
      const clientId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      const row = await checkInRpc(gym.id, clientId)
      if (!row) throw new Error('empty check_in response')
      setCheckins((previous) => [{ ...toEntry(row), distance }, ...previous])
      setNotice(row.bonus_points
        ? `เช็คอินสำเร็จ รับ +${row.points} PTS และโบนัสสตรีคครั้งแรก +${row.bonus_points} PTS`
        : `เช็คอินที่ ${gym.name} แล้ว รับ +${row.points} PTS`)
      setSelectedGymId(null)
      setGymListOpen(false)
      setBoardVersion((version) => version + 1)
    } catch (err) {
      setNotice(apiErrorMessage(err))
    } finally {
      setCheckingIn(false)
      setConfirmGym(null)
    }
  }

  function openFooterModal(id) {
    setFooterModal(id)
    setFormNotice('')
  }

  function submitFooterForm(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const key = footerModal === 'feedback' ? FEEDBACK_KEY : SUGGESTIONS_KEY
    const submission = {
      id: `${Date.now()}`,
      submittedAt: new Date().toISOString(),
      ...Object.fromEntries(formData.entries()),
    }
    try {
      const saved = readArray(key)
      localStorage.setItem(key, JSON.stringify([submission, ...saved]))
      setFormNotice('ขอบคุณ! บันทึกข้อมูลนี้ไว้ในเบราว์เซอร์แล้ว')
      event.currentTarget.reset()
    } catch {
      setFormNotice('บันทึกข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง')
    }
  }

  function renderLeaderboard() {
    if (!user) return <p className="fit-empty" role="status">เข้าสู่ระบบด้วย Google เพื่อดูกระดานของกลุ่ม</p>
    if (groupStatus === 'error') return <p className="fit-empty" role="alert">{groupError}</p>
    if (groupStatus !== 'ready') return <p className="fit-empty" role="status">กำลังโหลดกลุ่ม...</p>
    if (!activeGroupId) return <p className="fit-empty" role="status">ยังไม่มีกลุ่ม ไปที่หน้าโปรไฟล์เพื่อสร้างหรือเข้ากลุ่ม</p>
    if (board.status === 'error' && !board.rows.length) return <p className="fit-empty" role="alert">{board.error}</p>
    if (!board.rows.length) return <p className="fit-empty" role="status">กำลังโหลดกระดาน...</p>
    return <TopThreeChallenge players={rankedPlayers} />
  }

  const nav = navItems.map(({ id, label, icon: Icon }) => (
    <button key={id} type="button" className={`fit-nav-link ${view === id ? 'active' : ''}`} onClick={() => setView(id)}>
      <Icon size={17} /> {label}
    </button>
  ))

  const footerModalTitle = footerModal === 'feedback'
    ? 'ความคิดเห็นต่อผู้พัฒนา'
    : footerModal === 'suggestion' ? 'แจ้งเพิ่มสาขายิม' : 'กติกา & การคิดคะแนน'

  return (
    <div className={`fit-app ${view === 'home' ? 'is-home-light' : ''}`}>
      <aside className="fit-sidebar">
        <a className="fit-brand" href="#home" onClick={(event) => { event.preventDefault(); setView('home') }}>
          <img className="fit-brand-logo" src={fitcheckLogo} alt="FitCheck" />
        </a>
        <div className="fit-nav-title">เมนูหลัก</div>
        <nav className="fit-nav">{nav}</nav>
        <div className="fit-sidebar-bottom">
          <div className="fit-streak"><Flame size={17} /><span><b>คอมโบต่อเนื่อง</b><small>{combo} วัน</small></span></div>
          <div className="fit-user"><MyAvatar /><b>{displayName || 'Tanawat'}</b></div>
        </div>
      </aside>

      <main className="fit-main">
        <header className="fit-topbar">
          <div><span className="fit-topbar-brand"><img className="fit-topbar-logo" src={fitcheckLogo} alt="FitCheck" /><span>FitCheck</span></span><i>/</i><b>{navItems.find((item) => item.id === view)?.label}</b></div>
          <button type="button" className="fit-topbar-profile" onClick={() => setView('profile')}>
            <MyAvatar /> {displayName || 'Tanawat'}
          </button>
        </header>

        {view === 'home' && (
          <div className="fit-content hv">
            <header className="hv-top">
              <MyAvatar className="hv-avatar" />
              <button type="button" className="hv-icon-btn" aria-label="ค้นหาสาขายิม" onClick={() => gymInputRef.current?.focus()}>
                <Search size={18} aria-hidden="true" />
              </button>
            </header>

            <div className="hv-greeting">
              <h1>{greetingNow()}, {displayName || 'Tanawat'}</h1>
              <p>{new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
            </div>

            <section className="hv-activity" aria-label="สรุปเดือนนี้">
              <div className="hv-ring-wrap">
                <div className="hv-ring">
                  <svg viewBox="0 0 120 120" aria-hidden="true">
                    <circle className="hv-ring-track" cx="60" cy="60" r="50" />
                    <circle className="hv-ring-fill" cx="60" cy="60" r="50" style={{ strokeDashoffset: 314.16 * (1 - monthRingPct / 100) }} />
                  </svg>
                  <div className="hv-ring-text"><b>{monthDays}</b><small>{monthTarget ? `/ ${monthTarget} วัน` : 'วัน'}</small></div>
                </div>
              </div>
              <ul className="hv-stats">
                <li><small>คะแนนเดือนนี้</small><b>{monthlyPoints}<em> PTS</em></b></li>
                <li><small>เช็คอินเดือนนี้</small><b>{monthlyEntries.length}<em> ครั้ง</em></b></li>
                <li><small>คอมโบ</small><b>{combo}<em> วัน</em></b></li>
              </ul>
            </section>

            <MonthlyGymProgress checkins={checkins} onChange={() => setTargetVersion((version) => version + 1)} />

            <section className="hv-section" aria-labelledby="hv-recent-title">
              <div className="hv-section-head">
                <h2 id="hv-recent-title">เช็คอินล่าสุด</h2>
                <button type="button" onClick={() => setView('activity')}>ดูทั้งหมด</button>
              </div>
              <ul className="hv-list">
                {checkins.slice(0, 3).map((entry) => (
                  <li className="hv-row" key={entry.id}>
                    <span className="hv-check" aria-hidden="true"><Check size={14} /></span>
                    <span className="hv-row-body">
                      <b>{entry.gymName}</b>
                      <small>{new Date(entry.timestamp).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {entry.distance}</small>
                    </span>
                    <span className="hv-pts">+{entry.points}</span>
                  </li>
                ))}
                {!checkins.length && (
                  <li className="hv-row hv-row-empty">
                    <span className="hv-check hv-check-muted" aria-hidden="true"><Dumbbell size={14} /></span>
                    <span className="hv-row-body"><b>ยังไม่มีการเช็คอิน</b><small>เลือกสาขาด้านล่างแล้วเช็คอินได้เลย</small></span>
                  </li>
                )}
              </ul>
            </section>

            <div className="fit-home-grid">
              <section className="fit-challenge-card" aria-label="กระดานผู้นำประจำเดือน">
                <header className="fit-card-heading">
                  <div><div className="fit-eyebrow">MONTHLY GYM CHALLENGE</div><h2>Top 3 นักเข้ายิม</h2></div>
                  <span>เช็คอิน +20 PTS</span>
                </header>
                {renderLeaderboard()}
              </section>

              <section className="fit-gym-panel" aria-labelledby="selected-gym-title">
                <div className="fit-gym-selected">
                  <div className="fit-gym-selected-copy">
                    <span className="fit-gym-icon"><Dumbbell size={18} /></span>
                    <span>
                      <small id="selected-gym-title">สาขาที่เลือก</small>
                      <b title={selectedGym?.name || 'กรุณาเลือกสาขา'}>{selectedGym?.name || 'กรุณาเลือกสาขา'}</b>
                      <small>{!user
                        ? 'เข้าสู่ระบบด้วย Google ก่อนเช็คอิน'
                        : selectedGym && position
                          ? formatDistance(distanceBetween(position.lat, position.lng, selectedGym.lat, selectedGym.lng))
                          : 'เลือกยิมก่อนเช็คอิน'}</small>
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`fit-primary-checkin ${selectedGym && user ? 'ready' : 'disabled'}`}
                    onClick={() => selectedGym && user && setConfirmGym(selectedGym)}
                    disabled={!selectedGym || !user || checkingIn}
                  >
                    <Check size={16} /> เช็คอิน <span>+20</span>
                  </button>
                </div>

                <div className="fit-gym-combobox" ref={gymComboRef}>
                  <div className="fit-combobox-input" data-open={gymListOpen} onClick={() => gymInputRef.current?.focus()}>
                    <Search size={16} aria-hidden="true" />
                    <input
                      ref={gymInputRef}
                      type="text"
                      role="combobox"
                      aria-label="ค้นหาหรือเลือกสาขายิม"
                      aria-expanded={gymListOpen}
                      aria-controls="gym-listbox"
                      aria-autocomplete="list"
                      aria-activedescendant={gymListOpen && options[activeIndex] ? `gym-option-${options[activeIndex].id}` : undefined}
                      autoComplete="off"
                      placeholder="ค้นหาหรือเลือกสาขายิม..."
                      value={gymListOpen ? search : (selectedGym?.name || '')}
                      onFocus={openPicker}
                      onClick={openPicker}
                      onChange={(event) => { setSearch(event.target.value); setActiveIndex(-1); setGymListOpen(true) }}
                      onKeyDown={onGymKeyDown}
                    />
                    <ChevronDown size={18} aria-hidden="true" />
                  </div>

                  {gymListOpen && (
                    <div className="fit-gym-dropdown">
                      <div className="fit-gym-tools">
                        <button type="button" className="fit-location" onClick={locateMe} disabled={locating}>
                          <LocateFixed size={14} /> {locating ? 'กำลังค้นหา…' : 'ค้นหาตำแหน่ง'}
                        </button>
                        <div className="fit-brand-filters">
                          {['ทั้งหมด', 'Fitness First', 'Jetts'].map((item) => (
                            <button key={item} type="button" className={brand === item ? 'active' : ''} onClick={() => setBrand(item)}>{item}</button>
                          ))}
                        </div>
                      </div>

                      <div className="fit-gym-listbox" id="gym-listbox" role="listbox" aria-label="รายชื่อสาขายิม">
                        {recentVisible.length > 0 && (
                          <div className="fit-gym-group-label" aria-hidden="true">
                            <MapPin size={13} /> {checkins.length ? 'สาขาที่ไปล่าสุด' : 'สาขายอดนิยม'}
                          </div>
                        )}
                        {recentVisible.map((gym, index) => (
                          <div
                            key={gym.id}
                            id={`gym-option-${gym.id}`}
                            role="option"
                            aria-selected={selectedGymId === gym.id}
                            className={`fit-gym-option ${index === activeIndex ? 'active' : ''} ${selectedGymId === gym.id ? 'selected' : ''}`}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => selectGym(gym)}
                            onMouseEnter={() => setActiveIndex(index)}
                          >
                            <span className="fit-gym-option-text"><b>{gym.name}</b><small>{gym.address}</small></span>
                            <em className="fit-gym-badge"><Clock3 size={11} aria-hidden="true" /> ล่าสุด</em>
                            {gym.distance !== null && <strong>{formatDistance(gym.distance)}</strong>}
                          </div>
                        ))}
                        {otherVisible.length > 0 && (
                          <div className="fit-gym-group-label" aria-hidden="true">
                            <Dumbbell size={13} /> สาขาทั้งหมด
                          </div>
                        )}
                        {otherVisible.map((gym, offset) => {
                          const index = recentVisible.length + offset
                          return (
                            <div
                              key={gym.id}
                              id={`gym-option-${gym.id}`}
                              role="option"
                              aria-selected={selectedGymId === gym.id}
                              className={`fit-gym-option ${index === activeIndex ? 'active' : ''} ${selectedGymId === gym.id ? 'selected' : ''}`}
                              onMouseDown={(event) => event.preventDefault()}
                              onClick={() => selectGym(gym)}
                              onMouseEnter={() => setActiveIndex(index)}
                            >
                              <span className="fit-gym-option-text"><b>{gym.name}</b><small>{gym.address}</small></span>
                              {gym.distance !== null && <strong>{formatDistance(gym.distance)}</strong>}
                            </div>
                          )
                        })}
                      </div>
                      {!options.length && <p className="fit-empty fit-gym-empty" role="status">ไม่พบสาขาที่ตรงกับคำค้น</p>}
                    </div>
                  )}
                </div>
                {notice && <p className="fit-notice" role="status">{notice}</p>}
              </section>
            </div>

            <div className="hv-guide">
              <Guide variant="home" />
            </div>

            <footer className="fit-footer" aria-label="ข้อมูลเพิ่มเติม">
              <button type="button" onClick={() => openFooterModal('feedback')}>ความคิดเห็นต่อผู้พัฒนา</button>
              <button type="button" onClick={() => openFooterModal('rules')}>กติกา &amp; การคิดคะแนน</button>
              <button type="button" onClick={() => openFooterModal('suggestion')}>แจ้งเพิ่มสาขายิม</button>
            </footer>
          </div>
        )}

        {view === 'activity' && (
          <section className="fit-secondary-view">
            <div className="fit-eyebrow"><span /> CHECK-IN LOG</div>
            <h1>กิจกรรมของฉัน</h1>
            <p>ประวัติการเช็คอินและคะแนนที่ได้รับ</p>
            {checkinStatus === 'loading' && <p className="fit-empty-history" role="status">กำลังโหลดประวัติ...</p>}
            {checkinStatus === 'error' && (
              <p className="fit-empty-history" role="alert">{checkinError} <button type="button" onClick={loadCheckins}>ลองอีกครั้ง</button></p>
            )}
            {checkins.length ? (
              <div className="fit-history-list">
                {checkins.map((entry) => (
                  <article className="fit-history-row" key={entry.id}>
                    <span className="fit-gym-icon"><Clock3 size={17} /></span>
                    <span><b>{entry.gymName}</b><small>{new Date(entry.timestamp).toLocaleString('th-TH')} · {entry.distance}</small></span>
                    <strong>+{entry.points} PTS</strong>
                  </article>
                ))}
              </div>
            ) : <p className="fit-empty-history">ยังไม่มีประวัติ ลองเลือกสาขาและเช็คอินดูนะ</p>}
          </section>
        )}

        {view === 'guide' && <section className="fit-guide-screen"><Guide variant="full" /></section>}
        {view === 'profile' && (
          <section className="fit-secondary-view">
            <div className="fit-eyebrow"><span /> YOUR PROFILE</div>
            <h1>โปรไฟล์ของฉัน</h1>
            <article className="fit-profile-card"><MyAvatar className="fit-profile-photo" /><div><h2>{displayName || 'Tanawat'}</h2><p>{checkins.length} เช็คอิน · {monthlyPoints} PTS เดือนนี้</p></div></article>
            <AccountPanel />
            {user && (
              <GroupPanel
                userId={user.id}
                groups={groups}
                status={groupStatus}
                error={groupError}
                activeGroupId={activeGroupId}
                onSelect={setActiveGroupId}
                onChanged={loadGroups}
              />
            )}
            <section className="fit-backup-panel" aria-labelledby="backup-title">
              <h2 id="backup-title">สำรองข้อมูล</h2>
              <p>ข้อมูลอยู่ในเบราว์เซอร์เครื่องนี้เท่านั้น ดาวน์โหลดไฟล์ JSON เก็บไว้ก่อนเปลี่ยนเครื่องหรือล้างแคช</p>
              <button type="button" className="fit-backup-button" onClick={downloadLocalBackup}>ส่งออกข้อมูลเป็น JSON</button>
            </section>
          </section>
        )}
      </main>

      <div className="fit-tabbar-host" data-theme="dark">
        <TabBar label="เมนูด้านล่าง" tabs={mobileTabs} value={view} onChange={setView} />
      </div>

      {confirmGym && (
        <div className="fit-confirm-backdrop" role="presentation" onClick={() => setConfirmGym(null)}>
          <section className="fit-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="checkin-confirm-title" onClick={(event) => event.stopPropagation()}>
            <span className="fit-confirm-icon"><MapPin size={22} /></span>
            <h2 id="checkin-confirm-title">ยืนยันเช็คอินที่ {confirmGym.name}?</h2>
            <p>เช็คอินครั้งนี้รับ +20 PTS{combo === 2 ? ' และอาจได้รับโบนัสสตรีค +10 PTS' : ''}</p>
            <div className="fit-confirm-actions">
              <button type="button" className="fit-confirm-cancel" onClick={() => setConfirmGym(null)}>ยกเลิก</button>
              <button type="button" className="fit-confirm-submit" onClick={() => checkIn(confirmGym)} disabled={checkingIn}><Check size={15} /> {checkingIn ? 'กำลังเช็คอิน…' : 'ยืนยันเช็คอิน'}</button>
            </div>
          </section>
        </div>
      )}

      {footerModal && (
        <div className="fit-footer-backdrop" role="presentation" onClick={() => setFooterModal(null)}>
          <section className="fit-footer-modal" role="dialog" aria-modal="true" aria-labelledby="footer-modal-title" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="fit-footer-close" aria-label="ปิดหน้าต่าง" onClick={() => setFooterModal(null)}><X size={19} /></button>
            <div className="fit-eyebrow"><span /> FITCHECK</div>
            <h2 id="footer-modal-title">{footerModalTitle}</h2>

            {footerModal === 'rules' ? (
              <div className="fit-rules-content">
                <p>เช็คอินที่สาขายิมเพื่อสะสมคะแนนและสร้างความต่อเนื่องในการออกกำลังกาย</p>
                <div><b>+20 PTS</b><span>ทุกครั้งที่เช็คอิน</span></div>
                <div><b>+10 PTS</b><span>โบนัสครั้งเดียว เมื่อทำสตรีคเช็คอินครบ 3 วันต่อเนื่อง</span></div>
                <small>โบนัสสตรีคมอบให้ได้หนึ่งครั้งต่อบัญชี</small>
              </div>
            ) : (
              <form className="fit-footer-form" onSubmit={submitFooterForm}>
                {footerModal === 'feedback' ? (
                  <>
                    <p>มีไอเดียหรือข้อเสนอแนะ? บอกเราได้เลย</p>
                    <label>หัวข้อ<input name="subject" required maxLength={100} placeholder="เรื่องที่อยากแนะนำ" /></label>
                    <label>ความคิดเห็น<textarea name="message" required rows={4} maxLength={1000} placeholder="เขียนความคิดเห็นของคุณ…" /></label>
                    <label>อีเมล (ไม่บังคับ)<input name="email" type="email" placeholder="you@example.com" /></label>
                  </>
                ) : (
                  <>
                    <p>แนะนำสาขาที่ยังไม่มีในรายการ</p>
                    <label>ชื่อยิม / สาขา<input name="branch" required maxLength={120} placeholder="เช่น Fitness First — สาขา…" /></label>
                    <label>ที่อยู่หรือย่าน<input name="location" required maxLength={200} placeholder="ระบุที่อยู่หรือย่าน" /></label>
                    <label>รายละเอียดเพิ่มเติม<textarea name="details" rows={3} maxLength={500} placeholder="ข้อมูลเพิ่มเติม (ไม่บังคับ)" /></label>
                  </>
                )}
                <button type="submit" className="fit-footer-submit">บันทึกข้อมูล</button>
              </form>
            )}
            {formNotice && <p className="fit-form-notice" role="status">{formNotice}</p>}
          </section>
        </div>
      )}
    </div>
  )
}

export default App
