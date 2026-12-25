import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import {
  Activity, Check, ChevronDown, Clock3, Dumbbell, Flame,
  LocateFixed, MapPin, Search, UserRound, X,
} from 'lucide-react'
import GroupLeaderboard from './components/GroupLeaderboard'
import GroupInvitePrompt from './components/GroupInvitePrompt'
import { captureInviteLink, clearPendingInvite } from './lib/groupInviteLink'
import { TabBar } from './components/ui/tab-bar'
import { useProfile } from './lib/ProfileProvider.jsx'
import { checkInAt, fetchMyCheckins } from './lib/fitcheckApi'
import { bangkokDay, bangkokMonth, dayNumber } from './lib/time'
import { useRemote } from './lib/useRemote'
import MonthlyGymProgress from './components/MonthlyGymProgress'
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
import './home-light.css'
import './home-carousel-ring.css'
import './tab-bar-host.css'
import './press-feedback.css'
import './secondary-light.css'
const ProfileGlassToggle = lazy(() => import('./components/ProfileGlassToggle'))

const FEEDBACK_KEY = 'fitcheck-feedback-v1'
const SUGGESTIONS_KEY = 'fitcheck-gym-suggestions-v1'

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

// สตรีคเช็คอินต่อเนื่อง (นับตามวันเวลาไทย เหมือนที่ server ใช้ตัดสินโบนัส)
function getCombo(entries) {
  const days = [...new Set(entries.map((entry) => bangkokDay(entry.timestamp)).filter(Boolean))]
    .sort()
    .reverse()
  if (!days.length) return 0
  if (dayNumber(bangkokDay()) - dayNumber(days[0]) > 1) return 0

  let streak = 1
  for (let index = 1; index < days.length; index += 1) {
    if (dayNumber(days[index - 1]) - dayNumber(days[index]) !== 1) break
    streak += 1
  }
  return streak
}

// ขอพิกัดปัจจุบันสำหรับเช็คอิน (server ตรวจระยะจากสาขา) คืน { coords } หรือ { error: ข้อความ }
function getCheckInPosition() {
  if (!navigator.geolocation || !window.isSecureContext) {
    return Promise.resolve({ error: 'ต้องเปิดผ่าน HTTPS และอนุญาต Location เพื่อเช็คอิน' })
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ coords }),
      (failure) => resolve({
        error: failure.code === failure.PERMISSION_DENIED
          ? 'ไม่ได้รับอนุญาตให้ใช้ Location กรุณาอนุญาตในเบราว์เซอร์แล้วลองอีกครั้ง'
          : 'ค้นหาตำแหน่งไม่สำเร็จ กรุณาลองอีกครั้ง',
      }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    )
  })
}

function greetingNow() {
  const hour = new Date().getHours()
  if (hour < 12) return 'สวัสดีตอนเช้า'
  if (hour < 17) return 'สวัสดีตอนบ่าย'
  return 'สวัสดีตอนเย็น'
}

function MyAvatar({ className = 'fit-avatar' }) {
  const { avatarUrl, displayName, user } = useProfile()
  return avatarUrl
    ? <img src={avatarUrl} alt="" className={className} />
    : <span className={`${className} fit-avatar-initial`}>{(displayName || (user ? "U" : "G")).charAt(0).toUpperCase()}</span>
}

function App({ initialInvite = null }) {
  const [view, setView] = useState('home')
  const [guideTarget, setGuideTarget] = useState(null)
  // Clear the Home->Gym Guide target when leaving Gym Guide, so the Gym Guide tab opens normally.
  useEffect(() => {
    if (view !== 'guide') setGuideTarget(null)
  }, [view])
  const [theme, setTheme] = useState(() => (typeof localStorage !== 'undefined' && localStorage.getItem('fitcheck-theme') === 'light' ? 'light' : 'dark'))
  useEffect(() => { try { localStorage.setItem('fitcheck-theme', theme) } catch { /* storage unavailable */ } }, [theme])
  const { user, ready, displayName, avatarUrl } = useProfile()
  const [pendingInvite, setPendingInvite] = useState(initialInvite)
  const [joinedGroup, setJoinedGroup] = useState(null)
  useEffect(() => {
    function onHashChange() {
      if (!window.location.hash.startsWith('#join=')) return
      setPendingInvite(captureInviteLink())
      setJoinedGroup(null)
      setView('home')
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  function dismissInvite() {
    clearPendingInvite()
    setPendingInvite(null)
  }
  function onInviteJoined(result, joinedUserId) {
    dismissInvite()
    setJoinedGroup({ id: result.group_id, userId: joinedUserId, alreadyMember: result.already_member })
    setView('home')
  }
  const myJoinedGroup = user && joinedGroup?.userId === user.id ? joinedGroup : null
  // เช็คอินอ่านจาก server (RLS: เห็นเฉพาะของตัวเอง) ไม่เก็บใน localStorage อีกต่อไป
  const checkinsRemote = useRemote(fetchMyCheckins, Boolean(user), user?.id ?? '')
  const checkins = useMemo(() => (checkinsRemote.data ?? []).map((entry) => ({
    ...entry,
    gymName: gyms.find((gym) => gym.id === entry.gymId)?.name ?? entry.gymId,
  })), [checkinsRemote.data])
  const [checkingIn, setCheckingIn] = useState(false)
  const [confirmError, setConfirmError] = useState('')
  const [leaderboardTick, setLeaderboardTick] = useState(0)
  const [selectedGymId, setSelectedGymId] = useState(null)
  const [gymFiltersOpen, setGymFiltersOpen] = useState(false)
  const [confirmGym, setConfirmGym] = useState(null)
  const [search, setSearch] = useState('')
  const [brand, setBrand] = useState('ทั้งหมด')
  const [position, setPosition] = useState(null)
  const [locating, setLocating] = useState(false)
  const [notice, setNotice] = useState('')
  const [footerModal, setFooterModal] = useState(null)
  const [formNotice, setFormNotice] = useState('')

  const selectedGym = gyms.find((gym) => gym.id === selectedGymId) || null
  const combo = getCombo(checkins)
  const thisMonth = bangkokMonth()
  const monthlyEntries = checkins.filter((entry) => bangkokMonth(entry.timestamp) === thisMonth)
  const monthlyPoints = monthlyEntries.reduce((sum, entry) => sum + entry.points + entry.bonusPoints, 0)

  // ข้อความสถานะของรายการเช็คอิน: ยังไม่ล็อกอิน / กำลังโหลด / error / ว่าง
  const checkinsMessage = !ready ? 'กำลังตรวจสอบการเข้าสู่ระบบ…'
    : !user ? 'เข้าสู่ระบบเพื่อดูประวัติและเช็คอิน'
    : checkinsRemote.status === 'error' ? checkinsRemote.error.message
    : checkinsRemote.status === 'ready' ? 'ยังไม่มีประวัติ ลองเลือกสาขาและเช็คอินดูนะ'
    : 'กำลังโหลดประวัติเช็คอิน…'
  const checkinsStatusRow = (
    <li className="hv-row hv-row-empty">
      <span className="hv-check hv-check-muted" aria-hidden="true"><Dumbbell size={14} /></span>
      <span className="hv-row-body">
        <b>{checkinsRemote.status === 'ready' ? 'ยังไม่มีการเช็คอิน' : checkinsMessage}</b>
        {checkinsRemote.status === 'ready' && <small>เลือกสาขาด้านล่างแล้วเช็คอินได้เลย</small>}
        {checkinsRemote.status === 'error' && (
          <small><button type="button" onClick={() => checkinsRemote.reload()}>ลองอีกครั้ง</button></small>
        )}
      </span>
    </li>
  )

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

  function selectGym(gym) {
    if (!gym) return
    setSelectedGymId(gym.id)
    setGymFiltersOpen(false)
    setSearch('')
    setNotice('')
  }

  function gymOptionText(gym) {
    return gym.distance === null || gym.distance === undefined
      ? gym.name
      : `${gym.name} · ${formatDistance(gym.distance)}`
  }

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

  // เช็คอินผ่าน RPC check_in: server ตรวจตัวตน ระยะจากสาขา การเช็คอินซ้ำ และคิดคะแนน/โบนัสเอง
  async function checkIn(gym) {
    if (!gym || checkingIn) return
    setCheckingIn(true)
    setConfirmError('')
    try {
      const { coords, error: locationError } = await getCheckInPosition()
      if (locationError) { setConfirmError(locationError); return }
      setPosition({ lat: coords.latitude, lng: coords.longitude })

      const { data, error } = await checkInAt(gym.id, coords.latitude, coords.longitude)
      if (error) { setConfirmError(error.message); return }

      setNotice(data.bonus_points > 0
        ? `เช็คอินสำเร็จ รับ +${data.points} PTS และโบนัสสตรีคครั้งแรก +${data.bonus_points} PTS`
        : `เช็คอินที่ ${gym.name} แล้ว รับ +${data.points} PTS`)
      setSelectedGymId(null)
      setGymFiltersOpen(false)
      setConfirmGym(null)
      checkinsRemote.reload({ silent: true })
      setLeaderboardTick((tick) => tick + 1)
    } finally {
      setCheckingIn(false)
    }
  }

  function openConfirm(gym) {
    setConfirmError('')
    setConfirmGym(gym)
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

  const nav = navItems.map(({ id, label, icon: Icon }) => (
    <button key={id} type="button" className={`fit-nav-link ${view === id ? 'active' : ''}`} onClick={() => setView(id)}>
      <Icon size={17} /> {label}
    </button>
  ))

  const footerModalTitle = footerModal === 'feedback'
    ? 'ความคิดเห็นต่อผู้พัฒนา'
    : footerModal === 'suggestion' ? 'แจ้งเพิ่มสาขายิม' : 'กติกา & การคิดคะแนน'

  return (
    <div className={`fit-app ${view === 'home' && theme === 'light' ? 'is-home-light' : ''}`} data-theme={theme}>
      <aside className="fit-sidebar">
        <a className="fit-brand" href="#home" onClick={(event) => { event.preventDefault(); setView('home') }}>
          <img className="fit-brand-logo" src={fitcheckLogo} alt="FitCheck" />
        </a>
        <div className="fit-nav-title">เมนูหลัก</div>
        <nav className="fit-nav">{nav}</nav>
        <div className="fit-sidebar-bottom">
          <div className="fit-streak"><Flame size={17} /><span><b>คอมโบต่อเนื่อง</b><small>{combo} วัน</small></span></div>
          <div className="fit-user"><MyAvatar /><b>{displayName || (user ? 'ผู้เล่น' : 'Guest')}</b></div>
        </div>
      </aside>

      <main className="fit-main">
        <header className="fit-topbar">
          <div><span className="fit-topbar-brand"><img className="fit-topbar-logo" src={fitcheckLogo} alt="FitCheck" /><span>FitCheck</span></span><i>/</i><b>{navItems.find((item) => item.id === view)?.label}</b></div>
          <button type="button" className="fit-topbar-profile" onClick={() => setView('profile')}>
            <MyAvatar /> {displayName || (user ? 'ผู้เล่น' : 'Guest')}
          </button>
        </header>

        {view === 'home' && (
          <div className="fit-content hv">
            {pendingInvite && <GroupInvitePrompt
              key={`${pendingInvite.code || 'invalid'}:${user?.id || 'guest'}`}
              invite={pendingInvite} user={user} ready={ready} displayName={displayName}
              onSignIn={() => { setView('profile'); window.scrollTo({ top: 0 }) }}
              onDismiss={dismissInvite} onJoined={onInviteJoined}
            />}
            {myJoinedGroup && !myJoinedGroup.dismissed && <section className="gl-invite gl-link-prompt" role="status">
              <b>{myJoinedGroup.alreadyMember ? 'คุณเป็นสมาชิกกลุ่มนี้อยู่แล้ว' : 'เข้าร่วมกลุ่มสำเร็จ!'}</b>
              <div className="gl-actions">
                <button type="button" className="gl-btn gl-link-primary" onClick={() => document.getElementById('monthly-group-challenge')?.scrollIntoView({ block: 'start' })}>ดูอันดับกลุ่ม</button>
                <button type="button" className="gl-btn gl-btn-ghost" onClick={() => setJoinedGroup((current) => ({ ...current, dismissed: true }))}>ปิด</button>
              </div>
            </section>}
            <header className="hv-top">
              <MyAvatar className="hv-avatar" />
            </header>

            <div className="hv-greeting">
              <h1>{greetingNow()}, {displayName || (user ? 'ผู้เล่น' : 'Guest')}</h1>
              <p>{new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
            </div>

              <section className="fit-gym-panel" aria-labelledby="checkin-panel-title">
                <div className="fit-polish-heading"><span className="fit-eyebrow">READY TO TRAIN</span><h2 id="checkin-panel-title">เช็คอินยิม</h2></div>
                <label className="fit-gym-selected fit-gym-compact-picker">
                  <span className="fit-gym-selected-copy" aria-hidden="true">
                    <span className="fit-gym-icon"><Dumbbell size={18} /></span>
                    <span>
                      <small>สาขาที่เลือก</small>
                      <b>{selectedGym?.name || 'กรุณาเลือกสาขา'}</b>
                      <small id="selected-gym-status">{selectedGym && position
                        ? formatDistance(distanceBetween(position.lat, position.lng, selectedGym.lat, selectedGym.lng))
                        : selectedGym ? 'ตรวจตำแหน่งเมื่อยืนยัน' : 'เลือกยิมก่อนเช็คอิน'}</small>
                    </span>
                  </span>
                  <ChevronDown className="fit-gym-compact-chevron" size={20} aria-hidden="true" />
                  <select
                    aria-label="เลือกสาขายิม"
                    aria-describedby="selected-gym-status"
                    value={selectedGymId || ''}
                    onChange={(event) => selectGym(gyms.find((gym) => gym.id === event.target.value))}
                  >
                    <option value="" disabled>เลือกสาขายิม...</option>
                    {selectedGym && !options.some((gym) => gym.id === selectedGym.id) && (
                      <option value={selectedGym.id} disabled>{selectedGym.name} (สาขาที่เลือก)</option>
                    )}
                    {recentVisible.length > 0 && (
                      <optgroup label={checkins.length ? 'สาขาที่ไปล่าสุด' : 'สาขายอดนิยม'}>
                        {recentVisible.map((gym) => <option key={gym.id} value={gym.id}>{gymOptionText(gym)}</option>)}
                      </optgroup>
                    )}
                    {otherVisible.length > 0 && (
                      <optgroup label="สาขาอื่น ๆ">
                        {otherVisible.map((gym) => <option key={gym.id} value={gym.id}>{gymOptionText(gym)}</option>)}
                      </optgroup>
                    )}
                  </select>
                </label>

                <div className="fit-gym-combobox fit-gym-native-picker">
                  <div className="fit-native-gym-actions">
                    <button type="button" className="fit-native-gym-filter" aria-expanded={gymFiltersOpen}
                      aria-controls="gym-native-filters" onClick={() => setGymFiltersOpen((open) => !open)}>
                      <Search size={15} aria-hidden="true" /> ค้นหา / กรอง
                      {(brand !== 'ทั้งหมด' || search.trim()) && <span>{options.length}/{gyms.length}</span>}
                      <ChevronDown size={14} aria-hidden="true" />
                    </button>
                    <button type="button" className="fit-location" onClick={locateMe} disabled={locating}>
                      <LocateFixed size={14} aria-hidden="true" /> {locating ? 'กำลังค้นหา…' : 'ค้นหาตำแหน่ง'}
                    </button>
                  </div>
                  {gymFiltersOpen && (
                    <div className="fit-native-gym-filters" id="gym-native-filters">
                      <label className="fit-combobox-input">
                        <Search size={16} aria-hidden="true" />
                        <input type="search" aria-label="ค้นหาชื่อสาขาหรือที่อยู่"
                          placeholder="ค้นหาชื่อสาขาหรือที่อยู่..." value={search}
                          onChange={(event) => setSearch(event.target.value)} />
                      </label>
                      <div className="fit-brand-filters" role="group" aria-label="กรองตามแบรนด์ยิม">
                        {['ทั้งหมด', 'Fitness First', 'Jetts'].map((item) => (
                          <button key={item} type="button" className={brand === item ? 'active' : ''}
                            aria-pressed={brand === item} onClick={() => setBrand(item)}>{item}</button>
                        ))}
                      </div>
                      <div className="fit-native-gym-results">
                        <span role="status">พบ {options.length} สาขา</span>
                        <button type="button" onClick={() => { setSearch(''); setBrand('ทั้งหมด') }}>ล้างตัวกรอง</button>
                      </div>
                    </div>
                  )}
                  {options.length === 0 && <p className="fit-empty fit-gym-empty" role="status">ไม่พบสาขาที่ตรงกับคำค้น</p>}
                </div>
                <div className="fit-checkin-action">
                  {user || !ready ? (
                    <button
                      type="button"
                      className={`fit-primary-checkin ${selectedGym && user ? 'ready' : 'disabled'}`}
                      onClick={() => selectedGym && openConfirm(selectedGym)}
                      disabled={!selectedGym || !user}
                    >
                      <Check size={16} /> เช็คอิน <span>+20</span>
                    </button>
                  ) : (
                    <button type="button" className="fit-primary-checkin ready" onClick={() => setView('profile')}>
                      <UserRound size={16} /> เข้าสู่ระบบ
                    </button>
                  )}
                </div>
                {ready && !user && <p className="fit-notice" role="status">เข้าสู่ระบบเพื่อเช็คอินและเก็บคะแนนของคุณ</p>}
                {notice && <p className="fit-notice" role="status">{notice}</p>}
              </section>

            <section className="hv-activity" aria-label="สรุปเดือนนี้">
              <ul className="hv-stats">
                <li><small>คะแนนเดือนนี้</small><b>{monthlyPoints}<em> PTS</em></b></li>
                <li><small>เช็คอินเดือนนี้</small><b>{monthlyEntries.length}<em> ครั้ง</em></b></li>
                <li><small>คอมโบ</small><b>{combo}<em> วัน</em></b></li>
              </ul>
            </section>

            <MonthlyGymProgress checkins={checkins} />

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
                      <small>{new Date(entry.timestamp).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small>
                    </span>
                    <span className="hv-pts">+{entry.points + entry.bonusPoints}</span>
                  </li>
                ))}
                {!checkins.length && checkinsStatusRow}
              </ul>
            </section>

            <div className="fit-home-grid">
              <section className="fit-challenge-card" id="monthly-group-challenge" aria-label="กระดานผู้นำประจำเดือน">
                <header className="fit-card-heading">
                  <div><div className="fit-eyebrow">MONTHLY GYM CHALLENGE</div><h2>Top 3 นักเข้ายิม</h2></div>
                  <span>เช็คอิน +20 PTS</span>
                </header>
                <GroupLeaderboard key={`${user?.id || "guest"}:${myJoinedGroup?.id || ""}`} initialGroupId={myJoinedGroup?.id || null} user={user} ready={ready} refreshToken={leaderboardTick} onRequestSignIn={() => setView('profile')} />
              </section>


            </div>

            <div className="hv-guide">
              <Guide
                variant="home"
                onOpenCategory={(catId) => {
                  setGuideTarget(catId)
                  setView('guide')
                  window.scrollTo({ top: 0 })
                }}
              />
            </div>

            <footer className="fit-footer" aria-label="ข้อมูลเพิ่มเติม">
              <button type="button" onClick={() => openFooterModal('feedback')}>ความคิดเห็นต่อผู้พัฒนา</button>
              <button type="button" onClick={() => openFooterModal('rules')}>กติกา &amp; การคิดคะแนน</button>
              <button type="button" onClick={() => openFooterModal('suggestion')}>แจ้งเพิ่มสาขายิม</button>
            </footer>
          </div>
        )}

        {view === 'activity' && (
          <section className="fit-secondary-view fit-activity-log">
            <div className="fit-eyebrow"><span /> CHECK-IN LOG</div>
            <h1>กิจกรรมของฉัน</h1>
            <p>ประวัติการเช็คอินและคะแนนที่ได้รับ</p>
            {checkins.length ? (
              <div className="fit-history-list">
                {checkins.map((entry) => (
                  <article className="fit-history-row" key={entry.id}>
                    <span className="fit-gym-icon"><Clock3 size={17} /></span>
                    <span><b>{entry.gymName}</b><small>{new Date(entry.timestamp).toLocaleString('th-TH')}{entry.bonusPoints > 0 ? ` · โบนัสสตรีค +${entry.bonusPoints}` : ''}</small></span>
                    <strong>+{entry.points + entry.bonusPoints} PTS</strong>
                  </article>
                ))}
              </div>
            ) : <p className="fit-empty-history" role={checkinsRemote.status === 'error' ? 'alert' : 'status'}>{checkinsMessage}</p>}
            {checkinsRemote.status === 'error' && (
              <button type="button" className="fit-backup-button" onClick={() => checkinsRemote.reload()}>ลองอีกครั้ง</button>
            )}
          </section>
        )}

        {view === 'guide' && <section className="fit-guide-screen"><Guide variant="full" initialCategory={guideTarget} /></section>}
        {view === 'profile' && (
          <section className="fit-secondary-view fit-polish-profile">
            <div className="fit-eyebrow"><span /> YOUR PROFILE</div>
            <h1>โปรไฟล์ของฉัน</h1>
            <article className="fit-profile-card"><MyAvatar className="fit-profile-photo" /><div><h2>{displayName || (user ? 'ผู้เล่น' : 'Guest')}</h2><p>{monthlyEntries.length} เช็คอิน · {monthlyPoints} PTS เดือนนี้</p></div></article>
            <Suspense fallback={<button type="button" className="fit-theme-toggle" aria-pressed={theme === 'light'} onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>{theme === 'light' ? 'สลับเป็นโหมดมืด (ดำ-เขียว)' : 'สลับเป็นโหมดสว่าง (ขาว-ครีม)'}</button>}>
              <ProfileGlassToggle checked={theme === 'dark'} onChange={(checked) => setTheme(checked ? 'dark' : 'light')} />
            </Suspense>

            <AccountPanel compactIdentity />
            <section className="fit-backup-panel" aria-labelledby="backup-title">
              <h2 id="backup-title">สำรองข้อมูล</h2>
              <p>ประวัติเช็คอินและคะแนนใหม่เก็บในบัญชีออนไลน์ของคุณแล้ว ไฟล์นี้สำรองเฉพาะข้อมูลที่ยังอยู่ในเบราว์เซอร์เครื่องนี้ (ประวัติเช็คอินเดิม เป้าหมายรายเดือน ข้อความที่ส่งถึงผู้พัฒนา) ดาวน์โหลดเก็บไว้ก่อนเปลี่ยนเครื่องหรือล้างแคช</p>
              <button type="button" className="fit-backup-button" onClick={downloadLocalBackup}>ส่งออกข้อมูลเป็น JSON</button>
            </section>
          </section>
        )}
      </main>

      <div className="fit-tabbar-host" data-theme={theme}>
        <TabBar label="เมนูด้านล่าง" tabs={mobileTabs} value={view} onChange={setView} />
      </div>

      {confirmGym && (
        <div className="fit-confirm-backdrop" role="presentation" onClick={() => !checkingIn && setConfirmGym(null)}>
          <section className="fit-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="checkin-confirm-title" onClick={(event) => event.stopPropagation()}>
            <span className="fit-confirm-icon"><MapPin size={22} /></span>
            <h2 id="checkin-confirm-title">ยืนยันเช็คอินที่ {confirmGym.name}?</h2>
            <p>เช็คอินครั้งนี้รับ +20 PTS{combo === 2 ? ' และอาจได้รับโบนัสสตรีค +10 PTS (ครั้งเดียวต่อบัญชี)' : ''} ระบบจะตรวจตำแหน่งของคุณว่าอยู่ใกล้สาขา</p>
            {confirmError && <p className="fit-notice" role="alert">{confirmError}</p>}
            <div className="fit-confirm-actions">
              <button type="button" className="fit-confirm-cancel" onClick={() => setConfirmGym(null)} disabled={checkingIn}>ยกเลิก</button>
              <button type="button" className="fit-confirm-submit" onClick={() => checkIn(confirmGym)} disabled={checkingIn}>
                <Check size={15} /> {checkingIn ? 'กำลังเช็คอิน…' : confirmError ? 'ลองอีกครั้ง' : 'ยืนยันเช็คอิน'}
              </button>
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
                <small>โบนัสสตรีคมอบให้ได้หนึ่งครั้งต่อบัญชี และต้องอยู่ในรัศมีสาขาจึงจะเช็คอินได้</small>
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
