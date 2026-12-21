import { useState } from 'react'
import { Copy, KeyRound, Plus, RefreshCw, Users } from 'lucide-react'
import { apiErrorMessage, createGroup, joinGroup, rotateInvite } from '../lib/api'
import '../group-panel.css'

const MAX_GROUPS = 5

// จัดการกลุ่มในหน้าโปรไฟล์: สร้าง เข้าด้วยรหัส เลือกกลุ่มที่จะดู และออกรหัสใหม่ (เฉพาะเจ้าของ)
export default function GroupPanel({ userId, groups, status, error, activeGroupId, onSelect, onChanged }) {
  const [newName, setNewName] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [formError, setFormError] = useState('')

  const active = groups.find((group) => group.id === activeGroupId) || null
  const isOwner = Boolean(active && active.owner_id === userId)
  const full = groups.length >= MAX_GROUPS

  async function run(action, success) {
    setBusy(true)
    setFormError('')
    setMessage('')
    try {
      const result = await action()
      await onChanged()
      if (success) setMessage(success(result))
    } catch (err) {
      setFormError(apiErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  function handleCreate(event) {
    event.preventDefault()
    const name = newName.trim()
    if (!name) return
    run(() => createGroup(name), (groupId) => {
      setNewName('')
      if (groupId) onSelect(groupId)
      return 'สร้างกลุ่มแล้ว'
    })
  }

  function handleJoin(event) {
    event.preventDefault()
    const code = joinCode.trim().toUpperCase()
    if (!code) return
    run(() => joinGroup(code), (groupId) => {
      setJoinCode('')
      if (groupId) onSelect(groupId)
      return 'เข้าร่วมกลุ่มแล้ว'
    })
  }

  function handleRotate() {
    if (!active) return
    run(() => rotateInvite(active.id), () => 'ออกรหัสเชิญใหม่แล้ว รหัสเดิมใช้ไม่ได้อีก')
  }

  function copyCode() {
    if (!active?.invite_code) return
    navigator.clipboard?.writeText(active.invite_code)
      .then(() => setMessage('คัดลอกรหัสแล้ว'))
      .catch(() => setMessage(`รหัส: ${active.invite_code}`))
  }

  return (
    <section className="gp-panel" aria-labelledby="group-title">
      <h2 id="group-title"><Users size={18} aria-hidden="true" /> กลุ่มของฉัน</h2>
      <p className="gp-hint">ดูกระดานคะแนนเฉพาะสมาชิกในกลุ่ม สูงสุด {MAX_GROUPS} กลุ่ม ({groups.length}/{MAX_GROUPS})</p>

      {status === 'loading' && <p className="gp-status" role="status">กำลังโหลดกลุ่ม...</p>}
      {status === 'error' && (
        <p className="gp-error" role="alert">{error}{' '}<button type="button" onClick={onChanged}>ลองอีกครั้ง</button></p>
      )}
      {status === 'ready' && !groups.length && <p className="gp-status">ยังไม่มีกลุ่ม สร้างกลุ่มใหม่หรือใส่รหัสเชิญจากเพื่อน</p>}

      {groups.length > 0 && (
        <ul className="gp-list" aria-label="รายการกลุ่ม">
          {groups.map((group) => (
            <li key={group.id}>
              <button
                type="button"
                className={`gp-chip ${group.id === activeGroupId ? 'active' : ''}`}
                aria-pressed={group.id === activeGroupId}
                onClick={() => onSelect(group.id)}
              >
                {group.name}{group.owner_id === userId ? ' · เจ้าของ' : ''}
              </button>
            </li>
          ))}
        </ul>
      )}

      {isOwner && (
        <div className="gp-invite">
          <span><KeyRound size={14} aria-hidden="true" /> รหัสเชิญ <b>{active.invite_code}</b></span>
          <div className="gp-actions">
            <button type="button" onClick={copyCode} disabled={busy}><Copy size={14} aria-hidden="true" /> คัดลอก</button>
            <button type="button" onClick={handleRotate} disabled={busy}><RefreshCw size={14} aria-hidden="true" /> ออกรหัสใหม่</button>
          </div>
        </div>
      )}

      <form className="gp-form" onSubmit={handleCreate}>
        <label>
          ชื่อกลุ่มใหม่
          <input value={newName} maxLength={40} onChange={(event) => setNewName(event.target.value)} placeholder="เช่น แก๊งเช้า" disabled={busy || full} />
        </label>
        <button type="submit" disabled={busy || full || !newName.trim()}><Plus size={14} aria-hidden="true" /> สร้างกลุ่ม</button>
      </form>

      <form className="gp-form" onSubmit={handleJoin}>
        <label>
          รหัสเชิญ
          <input value={joinCode} maxLength={10} onChange={(event) => setJoinCode(event.target.value)} placeholder="เช่น 8CD99A7389" disabled={busy || full} />
        </label>
        <button type="submit" disabled={busy || full || !joinCode.trim()}>เข้าร่วม</button>
      </form>

      {full && <p className="gp-hint">ครบ {MAX_GROUPS} กลุ่มแล้ว ต้องออกจากกลุ่มก่อนจึงจะสร้างหรือเข้าร่วมเพิ่มได้</p>}
      {message && <p className="gp-message" role="status">{message}</p>}
      {formError && <p className="gp-error" role="alert">{formError}</p>}
    </section>
  )
}
