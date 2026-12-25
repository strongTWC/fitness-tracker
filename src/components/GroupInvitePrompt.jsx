import { useEffect, useRef, useState } from 'react'
import { Loader2, LogIn, Users } from 'lucide-react'
import { joinGroupByCode, supabaseConfigured } from '../lib/fitcheckApi'

export default function GroupInvitePrompt({ invite, user, ready, displayName, onSignIn, onDismiss, onJoined }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])

  async function join() {
    if (!user || !invite.code || !ready || inFlight.current || !supabaseConfigured) return
    inFlight.current = true
    setBusy(true)
    setError('')
    const { data, error: failure } = await joinGroupByCode(invite.code)
    inFlight.current = false
    if (!active.current) return
    setBusy(false)
    if (failure) {
      setError(failure.message)
      return
    }
    onJoined(data, user.id)
  }

  return (
    <section className="gl-invite gl-link-prompt" aria-labelledby="group-invite-title">
      <div className="gl-link-heading"><Users size={22} aria-hidden="true" /><h2 id="group-invite-title">คำเชิญเข้ากลุ่ม FitCheck</h2></div>
      {invite.invalid ? <p role="alert">ลิงก์เชิญไม่ถูกต้อง กรุณาขอลิงก์ใหม่จากเจ้าของกลุ่ม</p>
        : !supabaseConfigured ? <p role="alert">บริการออนไลน์ยังไม่พร้อมใช้งาน</p>
        : !ready ? <p role="status">กำลังตรวจสอบการเข้าสู่ระบบ…</p>
        : !user ? <p>เข้าสู่ระบบก่อน แล้วกดเข้าร่วมกลุ่มได้เลย ไม่ต้องกรอกรหัส</p>
        : <p>เข้าร่วมกลุ่มด้วยบัญชี <b>{displayName || user.email || 'ของคุณ'}</b> เพื่อแชร์ชื่อและคะแนนกับสมาชิกในกลุ่ม</p>}
      {error && <p className="gl-error" role="alert">{error}</p>}
      <div className="gl-actions">
        {!invite.invalid && supabaseConfigured && ready && (user
          ? <button type="button" className="gl-btn gl-link-primary" onClick={join} disabled={busy}>{busy ? <Loader2 size={16} className="gl-spin" /> : <Users size={16} />} เข้าร่วมกลุ่ม</button>
          : <button type="button" className="gl-btn gl-link-primary" onClick={onSignIn}><LogIn size={16} /> เข้าสู่ระบบ</button>)}
        <button type="button" className="gl-btn gl-btn-ghost" onClick={onDismiss} disabled={busy}>ยกเลิก</button>
      </div>
    </section>
  )
}
