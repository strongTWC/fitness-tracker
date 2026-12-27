import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Copy, KeyRound, Link2, Loader2, LogIn, Plus, RefreshCw, Users, X } from 'lucide-react'
import GroupManagement from './GroupManagement'
import TopThreeChallenge from './TopThreeChallenge'
import { useProfile } from '../lib/ProfileProvider.jsx'
import { leaderboardPlayers } from '../lib/leaderboardPlayers.js'
import {
  createGroup, fetchMyGroups, formatInviteCode, getGroupLeaderboard,
  joinGroupByCode, rotateGroupInvite, groupManagementAvailable, supabaseConfigured,
} from '../lib/fitcheckApi'
import { buildInviteLink } from '../lib/groupInviteLink'
import { readLastGroup, rememberGroup, forgetGroup, selectMemberGroup } from '../lib/leaderboardSelection.js'
import { bangkokMonth } from '../lib/time'
import { POLL_INTERVAL_MS, usePolling, useRemote } from '../lib/useRemote'
import '../group-leaderboard.css'

const timeFormatter = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const dateFormatter = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })

function Notice({ tone = 'info', children, action }) {
  return (
    <div className={`gl-notice gl-notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <span>{children}</span>
      {action}
    </div>
  )
}

// แสดงรหัสเชิญดิบหลังสร้างกลุ่ม/หมุนรหัสเท่านั้น (DB เก็บแค่ hash จึงเรียกดูซ้ำไม่ได้)
function InviteCode({ invite, onDismiss }) {
  const [copied, setCopied] = useState('')
  const code = formatInviteCode(invite.code)

  const link = buildInviteLink(invite.code)

  async function copy(value, message) {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(message)
    } catch {
      setCopied('คัดลอกไม่สำเร็จ กรุณาเลือกข้อความแล้วคัดลอกเอง')
    }
  }

  async function share() {
    try {
      await navigator.share({ title: 'เข้าร่วมกลุ่ม FitCheck', url: link })
    } catch (error) {
      if (error?.name !== 'AbortError') setCopied('แชร์ไม่สำเร็จ ลองคัดลอกลิงก์แทน')
    }
  }

  return (
    <div className="gl-invite">
      <small>เชิญเพื่อนเข้ากลุ่ม “{invite.groupName}”</small>
      <b>ส่งลิงก์ให้เพื่อนเข้าร่วมได้เลย</b>
      <small>แสดงลิงก์ครั้งเดียว · หมดอายุ {dateFormatter.format(new Date(invite.expiresAt))} · แชร์กับคนที่ต้องการเชิญเท่านั้น</small>
      {link && <input className="gl-invite-link" aria-label="ลิงก์เชิญกลุ่ม" value={link} readOnly onFocus={(event) => event.target.select()} />}
      <div className="gl-actions">
        {link && <button type="button" className="gl-btn gl-link-primary" onClick={() => copy(link, 'คัดลอกลิงก์แล้ว')}><Link2 size={16} /> คัดลอกลิงก์</button>}
        {link && typeof navigator.share === 'function' && <button type="button" className="gl-btn gl-btn-ghost" onClick={share}>แชร์</button>}
        <button type="button" className="gl-btn gl-btn-ghost" onClick={onDismiss}>ปิด</button>
      </div>
      <details>
        <summary>ใช้รหัสเชิญแทน (สำรอง)</summary>
        <code>{code}</code>
        <button type="button" className="gl-btn gl-btn-ghost" onClick={() => copy(code, 'คัดลอกรหัสแล้ว')}><Copy size={14} /> คัดลอกรหัส</button>
      </details>
      {copied && <small role="status">{copied}</small>}
    </div>
  )
}

function CreateGroupForm({ onCreated }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    const { data, error: failure } = await createGroup(name.trim())
    setBusy(false)
    if (failure) { setError(failure.message); return }
    setName('')
    onCreated(data)
  }

  return (
    <form className="gl-form" onSubmit={submit}>
      <label>
        <span>สร้างกลุ่มใหม่</span>
        <input value={name} onChange={(event) => setName(event.target.value)} maxLength={40} required placeholder="ชื่อกลุ่ม เช่น ทีมยิมเช้า" />
      </label>
      <button type="submit" className="gl-btn" disabled={busy || !name.trim()}>
        {busy ? <Loader2 size={14} className="gl-spin" /> : <Plus size={14} />} สร้างกลุ่ม
      </button>
      {error && <p className="gl-error" role="alert">{error}</p>}
    </form>
  )
}

function JoinGroupForm({ onJoined }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    const { data, error: failure } = await joinGroupByCode(code)
    setBusy(false)
    if (failure) { setError(failure.message); return }
    setCode('')
    onJoined(data)
  }

  return (
    <form className="gl-form" onSubmit={submit}>
      <label>
        <span>เข้าร่วมด้วยรหัสเชิญ</span>
        <input value={code} onChange={(event) => setCode(event.target.value)} maxLength={32} required autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX-XXXX" />
      </label>
      <button type="submit" className="gl-btn" disabled={busy || !code.trim()}>
        {busy ? <Loader2 size={14} className="gl-spin" /> : <KeyRound size={14} />} เข้าร่วม
      </button>
      {error && <p className="gl-error" role="alert">{error}</p>}
    </form>
  )
}

// Mount board per member group so an earlier group's pending response can never render in a new one.
function SelectedBoard({ groupId, user, refreshToken }) {
  const { user: profileUser, profile, avatarUrl } = useProfile()
  const boardRemote = useRemote(() => getGroupLeaderboard(groupId, bangkokMonth()), true, groupId)
  const [updatedAt, setUpdatedAt] = useState(null)
  const [refreshing, setRefreshing] = useState(false)
  const firstToken = useRef(refreshToken)
  useEffect(() => {
    if (boardRemote.status === 'ready') setUpdatedAt(new Date())
  }, [boardRemote.data])
  usePolling(() => boardRemote.reload({ silent: true }), POLL_INTERVAL_MS, true)
  useEffect(() => {
    if (refreshToken === firstToken.current) return
    firstToken.current = refreshToken
    boardRemote.reload({ silent: true })
  }, [refreshToken])
  async function refreshBoard() {
    if (refreshing) return
    setRefreshing(true)
    try { await boardRemote.reload({ silent: true }) } finally { setRefreshing(false) }
  }
  const players = leaderboardPlayers(boardRemote.data ?? [], user.id, profileUser?.id, profile?.avatar_path, avatarUrl)
  const everyoneZero = players.length > 0 && players.every(player => player.pts === 0)
  if (boardRemote.status === 'loading') return <p className="gl-loading" role="status"><Loader2 size={16} className="gl-spin" /> กำลังโหลดอันดับ…</p>
  if (boardRemote.status === 'error' || boardRemote.error) return <Notice tone="error" action={<button type="button" className="gl-btn gl-btn-ghost" onClick={() => boardRemote.reload()}><RefreshCw size={14} /> ลองอีกครั้ง</button>}>{boardRemote.error.message}</Notice>
  if (boardRemote.status !== 'ready') return null
  return <>
    {players.length === 0 ? <Notice>กลุ่มนี้ยังไม่มีสมาชิก</Notice> : <TopThreeChallenge players={players} />}
    {everyoneZero && <Notice>ยังไม่มีใครเช็คอินในเดือนนี้ เป็นคนแรกเลย!</Notice>}
    <div className="gl-board-update">
      <p className="gl-updated">{updatedAt && <>อัปเดตล่าสุด {timeFormatter.format(updatedAt)}<br/></>}อัตโนมัติทุก {POLL_INTERVAL_MS / 1000} วินาที</p>
      <button type="button" className="gl-btn gl-btn-ghost gl-refresh" onClick={refreshBoard} disabled={refreshing}><RefreshCw size={15} className={refreshing ? 'gl-spin' : ''}/> รีเฟรชคะแนน</button>
    </div>
  </>
}

function GroupSheet({ open, onClose, groups, selected, userId, onSelect, onCreated, onJoined, onRotate, rotating, rotateError, managementReady, onChanged }) {
  const dialogRef = useRef(null)
  const [mode, setMode] = useState(null)
  const [busy, setBusy] = useState(false)
  useLayoutEffect(() => {
    if (!open) return
    const dialog = dialogRef.current
    const trigger = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.showModal()
    dialog.querySelector('.gl-sheet-close')?.focus({ preventScroll: true })
    return () => {
      if (dialog.open) dialog.close()
      document.body.style.overflow = previousOverflow
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [open])
  useEffect(() => { if (!open) {setMode(null);setBusy(false)} }, [open])
  if (!open) return null
  return <dialog ref={dialogRef} id="gl-group-sheet" className="gl-sheet" aria-labelledby="gl-sheet-title" onCancel={event => {event.preventDefault(); if(!busy && !rotating) onClose()}} onClick={event => {if (event.target === event.currentTarget && !busy && !rotating) onClose()}}>
    <div className="gl-sheet-body">
      <span className="gl-sheet-handle" aria-hidden="true" />
      <header className="gl-sheet-header"><div><small>{mode === "settings" ? "GROUP SETTINGS" : "MONTHLY CHALLENGE"}</small><h3 id="gl-sheet-title">{mode === "settings" ? "จัดการกลุ่ม" : "กลุ่มของฉัน"}</h3><p>{mode === "settings" ? "การตั้งค่าเฉพาะกลุ่มที่เลือก" : "เลือกกลุ่มที่ต้องการดูอันดับ"}</p></div><button type="button" className="gl-btn gl-btn-ghost gl-sheet-close" aria-label="ปิดหน้าต่างกลุ่ม" onClick={onClose} disabled={busy || rotating}><X size={20}/></button></header>
      {mode === 'settings' && managementReady && selected ? <GroupManagement key={selected.id + ':' + selected.name} group={selected} isOwner={selected.owner_id === userId} onBack={()=>setMode(null)} onChanged={onChanged} onRotate={onRotate} rotating={rotating} rotateError={rotateError} busy={busy} setBusy={setBusy}/> : <>
      <div className="gl-sheet-list">
        {groups.map(group => <button key={group.id} type="button" className="gl-group-option" aria-pressed={group.id === selected?.id} onClick={() => onSelect(group.id)}><span className="gl-group-icon"><Users size={20}/></span><span className="gl-group-copy"><b>{group.name}</b><small>{group.owner_id === userId ? 'เจ้าของกลุ่ม' : 'สมาชิกกลุ่ม'}</small></span>{group.id === selected?.id && <Check size={21} aria-hidden="true"/>}</button>)}
      </div>
      <div className="gl-sheet-actions">
        <button className="gl-btn gl-btn-ghost" type="button" aria-expanded={mode === 'join'} onClick={() => setMode(mode === 'join' ? null : 'join')}><Link2 size={16}/> เข้าร่วมกลุ่ม</button>
        <button className="gl-btn gl-primary" type="button" aria-expanded={mode === 'create'} onClick={() => setMode(mode === 'create' ? null : 'create')}><Plus size={16}/> สร้างกลุ่ม</button>
      </div>
      {mode === 'join' && <div className="gl-sheet-form"><p>เปิดลิงก์เชิญที่เพื่อนส่งให้ หรือกรอกรหัสด้านล่าง</p><JoinGroupForm onJoined={onJoined}/></div>}
      {mode === 'create' && <div className="gl-sheet-form"><CreateGroupForm onCreated={onCreated}/></div>}
      {managementReady && selected && <button className="gl-btn gl-btn-ghost" type="button" onClick={()=>setMode('settings')}>จัดการกลุ่ม “{selected.name}”</button>}
      {selected?.owner_id === userId && !managementReady && <div className="gl-sheet-form"><small>เชิญเพื่อนเข้ากลุ่ม “{selected.name}”</small><button type="button" className="gl-btn gl-btn-ghost" onClick={onRotate} disabled={rotating}>{rotating ? <Loader2 size={14} className="gl-spin"/> : <RefreshCw size={14}/>} สร้างลิงก์เชิญใหม่</button>{rotateError && <p className="gl-error" role="alert">{rotateError}</p>}</div>}
      <p className="gl-sheet-foot">กลุ่มส่วนตัว · เข้าร่วมด้วยคำเชิญเท่านั้น</p></>}
    </div>
  </dialog>
}

export default function GroupLeaderboard(props) {
  // Separate account subtree; loading another account must not reveal old groups or invites.
  return <MemberLeaderboard key={props.user?.id || 'guest'} {...props}/>
}
function MemberLeaderboard({ user, ready, refreshToken = 0, onRequestSignIn, initialGroupId = null }) {
  const signedIn = Boolean(user)
  const groupsRemote = useRemote(fetchMyGroups, signedIn, user?.id ?? '')
  const groups = groupsRemote.data ?? []
  // Both gates are required: build-level explicit rollout AND confirmed backend migration.
  const capability = useRemote(groupManagementAvailable, signedIn && import.meta.env.VITE_GROUP_MANAGEMENT_ENABLED === 'true', user?.id ?? '')
  const managementReady = capability.status === 'ready' && capability.data === true
  const [groupNotice, setGroupNotice] = useState('')
  usePolling(() => groupsRemote.reload({ silent: true }), POLL_INTERVAL_MS, signedIn && managementReady)
  const [selectedId, setSelectedId] = useState(() => readLastGroup(user?.id) || initialGroupId)
  const [invite, setInvite] = useState(null)
  const [rotating, setRotating] = useState(false)
  const [rotateError, setRotateError] = useState('')
  const [showManage, setShowManage] = useState(false)
  const selected = selectMemberGroup(groups, selectedId)
  const selectedGroupId = selected?.id ?? null
  useEffect(() => {
    if (groupsRemote.status !== 'ready' || !selectedGroupId) return
    setSelectedId(selectedGroupId)
    rememberGroup(user?.id, selectedGroupId)
  }, [groupsRemote.status, selectedGroupId, user?.id])
  useEffect(() => { setRotateError('') }, [selectedGroupId])

  function groupChanged(mode, groupId) {
    setShowManage(false)
    setInvite(null)
    if (mode !== 'rename') {forgetGroup(user?.id, groupId);setSelectedId(null)}
    setGroupNotice(mode === 'rename' ? 'เปลี่ยนชื่อกลุ่มแล้ว' : mode === 'delete' ? 'ลบกลุ่มแล้ว คะแนนและประวัติส่วนตัวยังอยู่' : 'ออกจากกลุ่มแล้ว คะแนนและประวัติส่วนตัวยังอยู่')
    groupsRemote.reload()
  }

  function handleCreated(result) {
    setSelectedId(result.group_id)
    groupsRemote.reload().then(() => {
      const created = { groupId: result.group_id, code: result.invite_code, expiresAt: result.expires_at }
      setInvite({ ...created, groupName: '' })
    })
    setShowManage(false)
  }

  function handleJoined(result) {
    setSelectedId(result.group_id)
    groupsRemote.reload()
    setShowManage(false)
  }

  async function rotate() {
    if (!selected || selected.owner_id !== user?.id || rotating) return
    if (!window.confirm(`สร้างลิงก์เชิญใหม่ให้กลุ่ม “${selected.name}”? ลิงก์และรหัสเดิมจะใช้ไม่ได้ทันที`)) return
    setRotating(true)
    setRotateError('')
    const { data, error } = await rotateGroupInvite(selected.id)
    setRotating(false)
    if (error) { setRotateError(error.message); return }
    setInvite({ groupId: data.group_id, groupName: selected.name, code: data.invite_code, expiresAt: data.expires_at })
    setShowManage(false)
  }

  // ใส่ชื่อกลุ่มให้รหัสที่เพิ่งสร้างเมื่อรายการกลุ่มโหลดเสร็จ
  const inviteView = invite && invite.groupId === selectedGroupId
    ? { ...invite, groupName: invite.groupName || groups.find((group) => group.id === invite.groupId)?.name || '' }
    : null

  if (!supabaseConfigured) {
    return <Notice>ยังไม่ได้ตั้งค่าบริการออนไลน์ จึงยังใช้กลุ่มและกระดานผู้นำไม่ได้</Notice>
  }
  if (!ready) {
    return <p className="gl-loading" role="status"><Loader2 size={16} className="gl-spin" /> กำลังตรวจสอบการเข้าสู่ระบบ…</p>
  }
  if (!signedIn) {
    return (
      <div className="gl-empty">
        <Users size={22} aria-hidden="true" />
        <b>เข้าสู่ระบบเพื่อแข่งกับเพื่อน</b>
        <p>สร้างกลุ่มหรือเข้าร่วมด้วยรหัสเชิญ แล้วดูอันดับคะแนนประจำเดือนของสมาชิกทุกคน</p>
        <button type="button" className="gl-btn" onClick={onRequestSignIn}><LogIn size={14} /> เข้าสู่ระบบ</button>
      </div>
    )
  }
  if (groupsRemote.status === 'loading' || groupsRemote.status === 'idle') {
    return <p className="gl-loading" role="status"><Loader2 size={16} className="gl-spin" /> กำลังโหลดกลุ่มของคุณ…</p>
  }
  if (groupsRemote.status === 'error') {
    return (
      <Notice
        tone="error"
        action={<button type="button" className="gl-btn gl-btn-ghost" onClick={() => groupsRemote.reload()}><RefreshCw size={14} /> ลองอีกครั้ง</button>}
      >
        {groupsRemote.error.message}
      </Notice>
    )
  }

  return (
    <div className="gl-root">
      {groupNotice && <Notice action={<button type="button" className="gl-btn gl-btn-ghost" onClick={()=>setGroupNotice("")}>ปิด</button>}>{groupNotice}</Notice>}
      {inviteView && <InviteCode invite={inviteView} onDismiss={() => setInvite(null)} />}

      {groups.length === 0 ? (
        <div className="gl-empty">
          <Users size={22} aria-hidden="true" />
          <b>คุณยังไม่มีกลุ่ม</b>
          <p>สร้างกลุ่มของคุณเอง หรือเข้าร่วมกลุ่มเพื่อนด้วยรหัสเชิญ</p>
          <CreateGroupForm onCreated={handleCreated} />
          <JoinGroupForm onJoined={handleJoined} />
        </div>
      ) : (
        <>
          <div className="gl-toolbar gl-smart-toolbar">
            <div className="gl-current-group"><span className="gl-group-icon"><Users size={20}/></span><span className="gl-group-copy"><small>กลุ่มปัจจุบัน</small><b>{selected.name}</b></span></div>
            <button type="button" className="gl-btn gl-btn-ghost gl-switch" aria-controls="gl-group-sheet" aria-haspopup="dialog" aria-expanded={showManage} onClick={() => setShowManage(true)}>{groups.length > 1 ? 'สลับกลุ่ม' : 'จัดการกลุ่ม'} <ChevronDown size={15}/></button>
          </div>
          <GroupSheet open={showManage} onClose={() => setShowManage(false)} groups={groups} selected={selected} userId={user.id}
            onSelect={id => {setSelectedId(id); setInvite(null); setShowManage(false)}} onCreated={handleCreated} onJoined={handleJoined}
            onRotate={rotate} rotating={rotating} rotateError={rotateError} managementReady={managementReady} onChanged={groupChanged}/>
          <SelectedBoard key={selectedGroupId} groupId={selectedGroupId} user={user} refreshToken={refreshToken}/>
        </>
      )}
    </div>
  )
}
