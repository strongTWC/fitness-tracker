import { useEffect, useState } from 'react'
import { LogIn, Loader2 } from 'lucide-react'
import { authAvailable, signInWithGoogle } from '../lib/auth'
import fitcheckLogo from '../assets/fitcheck-logo.png'
import '../sign-up.css'

const SIGN_IN_FAILED = 'สร้างบัญชีไม่สำเร็จ กรุณาลองอีกครั้ง'

// ถ้าล็อกอินล้มเหลวตอนกลับมาจาก Google, Supabase จะใส่ ?error=... ใน URL
// (ถ้าไม่อ่านตรงนี้ ผู้ใช้จะเห็นหน้าเดิมเฉย ๆ โดยไม่รู้ว่าล้มเหลว)
function readCallbackError() {
  return new URLSearchParams(window.location.search).has('error') ? SIGN_IN_FAILED : ''
}

// หน้าสร้างบัญชี: ใช้ Google OAuth เท่านั้น (ตรงกับ AccountPanel และ auth.js)
// ถ้ายังไม่ได้ตั้งค่า Supabase จะไม่แสดงอะไรเลย แอปทำงานบน localStorage ตามเดิม
export default function SignUp({ onSkip }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(readCallbackError)

  useEffect(() => {
    // ลบ error ออกจาก URL เพื่อไม่ให้ข้อความค้างเมื่อรีเฟรช
    if (error) window.history.replaceState(null, '', window.location.pathname)
  }, [error])

  if (!authAvailable) return null

  async function handleGoogle() {
    if (busy) return
    setBusy(true)
    setError('')
    const { error: signInError } = await signInWithGoogle()
    // สำเร็จแล้วเบราว์เซอร์จะ redirect ออกไป จึงมีเฉพาะกรณี error ที่กลับมาที่นี่
    if (signInError) {
      setError(SIGN_IN_FAILED)
      setBusy(false)
    }
  }

  return (
    <section className="fit-signup" aria-labelledby="signup-title">
      <img className="fit-signup-logo" src={fitcheckLogo} alt="FitCheck" />
      <h1 id="signup-title">สร้างบัญชี FitCheck</h1>
      <p className="fit-signup-lede">
        สร้างบัญชีด้วย Google ได้ในครั้งเดียว ตอนนี้ยังใช้แอปได้โดยไม่ต้องล็อกอิน
        การซิงก์คะแนนข้ามเครื่องจะเปิดในขั้นถัดไป
      </p>

      <div className="fit-signup-actions">
        <button
          type="button"
          className="fit-signup-google"
          onClick={handleGoogle}
          disabled={busy}
          aria-busy={busy}
        >
          {busy
            ? <Loader2 size={18} className="fit-signup-spin" aria-hidden="true" />
            : <LogIn size={18} aria-hidden="true" />}
          {busy ? 'กำลังเชื่อมต่อ…' : 'ดำเนินการต่อด้วย Google'}
        </button>

        {onSkip && (
          <button type="button" className="fit-signup-skip" onClick={onSkip} disabled={busy}>
            ไว้ทีหลัง
          </button>
        )}
      </div>

      {error && <p className="fit-signup-error" role="alert">{error}</p>}
    </section>
  )
}
