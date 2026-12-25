import { useEffect, useRef, useState } from 'react'
import { Copy, KeyRound, Link2, Loader2, LogIn, Plus, RefreshCw, Users } from 'lucide-react'
import TopThreeChallenge from './TopThreeChallenge'
import { useProfile } from '../lib/ProfileProvider.jsx'
import { leaderboardPlayers } from '../lib/leaderboardPlayers.js'
import {
  createGroup, fetchMyGroups, formatInviteCode, getGroupLeaderboard,
  joinGroupByCode, rotateGroupInvite, supabaseConfigured,
} from '../lib/fitcheckApi'
import { buildInviteLink } from '../lib/groupInviteLink'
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

// กระดานผู้นำของกลุ่ม: เลือกกลุ่ม ดูอันดับ สร้าง/เข้าร่วมกลุ่ม และหมุนรหัสเชิญ (เจ้าของกลุ่ม)
// อัปเดตอัตโนมัติทุก 45 วินาทีเมื่อแท็บมองเห็นอยู่ และทันทีที่ refreshToken เปลี่ยน (หลังเช็คอิน)
export default function GroupLeaderboard({ user, ready, refreshToken = 0, onRequestSignIn, initialGroupId = null }) {
  const { user: profileUser, profile, avatarUrl } = useProfile()
  const signedIn = Boolean(user)
  const groupsRemote = useRemote(fetchMyGroups, signedIn, user?.id ?? '')
  const groups = groupsRemote.data ?? []

  const [selectedId, setSelectedId] = useState(initialGroupId)
  const [invite, setInvite] = useState(null)
  const [rotating, setRotating] = useState(false)
  const [rotateError, setRotateError] = useState('')
  const [showManage, setShowManage] = useState(false)
  const [updatedAt, setUpdatedAt] = useState(null)

  const selected = groups.find((group) => group.id === selectedId) ?? groups[0] ?? null
  const selectedGroupId = selected?.id ?? null
  const isOwner = Boolean(selected && user && selected.owner_id === user.id)

  const boardRemote = useRemote(
    () => getGroupLeaderboard(selectedGroupId, bangkokMonth()),
    signedIn && Boolean(selectedGroupId),
    selectedGroupId ?? '',
  )

  // อัปเดตเวลา "ล่าสุด" เมื่อได้ข้อมูลใหม่
  useEffect(() => {
    if (boardRemote.status === 'ready') setUpdatedAt(new Date())
  }, [boardRemote.data])

  usePolling(() => boardRemote.reload({ silent: true }), POLL_INTERVAL_MS, signedIn && Boolean(selectedGroupId))

  // เช็คอินสำเร็จ -> รีเฟรชทันที (ข้ามรอบแรกตอน mount)
  const firstToken = useRef(refreshToken)
  useEffect(() => {
    if (refreshToken === firstToken.current) return
    boardRemote.reload({ silent: true })
  }, [refreshToken])

  // เปลี่ยนกลุ่ม: ไม่เหลือรหัสเชิญของกลุ่มอื่นบนจอ (รหัสของกลุ่มที่เพิ่งสร้างคงไว้)
  useEffect(() => {
    setInvite((current) => (current && current.groupId === selectedGroupId ? current : null))
    setRotateError('')
  }, [selectedGroupId])

  // ออกจากระบบหรือสลับบัญชี: ล้างทุกอย่างที่เป็นของบัญชีเดิม
  useEffect(() => {
    setInvite(null)
    setSelectedId(initialGroupId)
    setShowManage(false)
    setUpdatedAt(null)
  }, [user?.id])

  function handleCreated(result) {
    setSelectedId(result.group_id)
    groupsRemote.reload({ silent: true }).then(() => {
      const created = { groupId: result.group_id, code: result.invite_code, expiresAt: result.expires_at }
      setInvite({ ...created, groupName: '' })
    })
    setShowManage(false)
  }

  function handleJoined(result) {
    setSelectedId(result.group_id)
    groupsRemote.reload({ silent: true })
    setShowManage(false)
  }

  async function rotate() {
    if (!selected || rotating) return
    if (!window.confirm(`สร้างลิงก์เชิญใหม่ให้กลุ่ม “${selected.name}”? ลิงก์และรหัสเดิมจะใช้ไม่ได้ทันที`)) return
    setRotating(true)
    setRotateError('')
    const { data, error } = await rotateGroupInvite(selected.id)
    setRotating(false)
    if (error) { setRotateError(error.message); return }
    setInvite({ groupId: data.group_id, groupName: selected.name, code: data.invite_code, expiresAt: data.expires_at })
  }

  // ใส่ชื่อกลุ่มให้รหัสที่เพิ่งสร้างเมื่อรายการกลุ่มโหลดเสร็จ
  const inviteView = invite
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

  // The RPC returns names and points only. Attach the current user's already-authorized
  // profile photo by exact user ID. The path guard prevents stale photos on account switch.
  const players = leaderboardPlayers(boardRemote.data ?? [], user.id, profileUser?.id, profile?.avatar_path, avatarUrl)
  const everyoneZero = players.length > 0 && players.every((player) => player.pts === 0)

  return (
    <div className="gl-root">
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
          <div className="gl-toolbar">
            <label className="gl-select">
              <span className="gl-sr">เลือกกลุ่ม</span>
              <select value={selectedGroupId ?? ''} onChange={(event) => setSelectedId(event.target.value)}>
                {groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
              </select>
            </label>
            <button type="button" className="gl-btn gl-btn-ghost" aria-expanded={showManage} onClick={() => setShowManage((value) => !value)}>
              <Users size={14} /> จัดการกลุ่ม
            </button>
          </div>

          {showManage && (
            <div className="gl-manage">
              <CreateGroupForm onCreated={handleCreated} />
              <JoinGroupForm onJoined={handleJoined} />
              {isOwner && (
                <div className="gl-form">
                  <span>ลิงก์เชิญของกลุ่ม “{selected.name}”</span>
                  <button type="button" className="gl-btn gl-btn-ghost" onClick={rotate} disabled={rotating}>
                    {rotating ? <Loader2 size={14} className="gl-spin" /> : <RefreshCw size={14} />} สร้างลิงก์เชิญใหม่
                  </button>
                  {rotateError && <p className="gl-error" role="alert">{rotateError}</p>}
                </div>
              )}
            </div>
          )}

          {boardRemote.status === 'loading' && <p className="gl-loading" role="status"><Loader2 size={16} className="gl-spin" /> กำลังโหลดอันดับ…</p>}
          {boardRemote.status === 'error' && (
            <Notice
              tone="error"
              action={<button type="button" className="gl-btn gl-btn-ghost" onClick={() => boardRemote.reload()}><RefreshCw size={14} /> ลองอีกครั้ง</button>}
            >
              {boardRemote.error.message}
            </Notice>
          )}
          {boardRemote.status === 'ready' && (
            <>
              {players.length === 0
                ? <Notice>กลุ่มนี้ยังไม่มีสมาชิก</Notice>
                : <TopThreeChallenge players={players} />}
              {everyoneZero && <Notice>ยังไม่มีใครเช็คอินในเดือนนี้ เป็นคนแรกเลย!</Notice>}
              {boardRemote.error && <Notice tone="error">อัปเดตอันดับไม่สำเร็จ แสดงข้อมูลล่าสุดที่โหลดได้ ({boardRemote.error.message})</Notice>}
              {updatedAt && <p className="gl-updated">อัปเดตล่าสุด {timeFormatter.format(updatedAt)} · รีเฟรชอัตโนมัติทุก {POLL_INTERVAL_MS / 1000} วินาที</p>}
            </>
          )}
        </>
      )}
    </div>
  )
}
