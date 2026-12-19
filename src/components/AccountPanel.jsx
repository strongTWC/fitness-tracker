import { useEffect, useState } from 'react'
import { LogIn, LogOut } from 'lucide-react'
import {
  authAvailable,
  fetchDisplayName,
  getCurrentUser,
  onAuthChange,
  signInWithGoogle,
  signOut,
} from '../lib/auth'
import '../account-panel.css'

export default function AccountPanel() {
  const [user, setUser] = useState(null)
  const [displayName, setDisplayName] = useState(null)
  const [ready, setReady] = useState(!authAvailable)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!authAvailable) return undefined
    let active = true
    getCurrentUser().then((current) => {
      if (active) {
        setUser(current)
        setReady(true)
      }
    })
    const unsubscribe = onAuthChange((next) => {
      setUser(next)
      setReady(true)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    let active = true
    if (!user) {
      setDisplayName(null)
      return undefined
    }
    fetchDisplayName(user.id).then((name) => {
      if (active) setDisplayName(name)
    })
    return () => { active = false }
  }, [user])

  // ไม่แสดงอะไรเลยถ้ายังไม่ได้ตั้งค่า Supabase (แอปยังใช้ localStorage ตามเดิม)
  if (!authAvailable) return null

  async function handleSignIn() {
    setError('')
    const { error: signInError } = await signInWithGoogle()
    if (signInError) setError('เข้าสู่ระบบไม่สำเร็จ กรุณาลองอีกครั้ง')
  }

  async function handleSignOut() {
    setError('')
    const { error: signOutError } = await signOut()
    if (signOutError) setError('ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง')
  }

  return (
    <section className="fit-account-panel" aria-labelledby="account-title">
      <h2 id="account-title">บัญชี</h2>
      {!ready && <p>กำลังตรวจสอบการเข้าสู่ระบบ...</p>}
      {ready && !user && (
        <>
          <p>เข้าสู่ระบบด้วย Google การซิงก์คะแนนข้ามเครื่องจะเปิดในขั้นถัดไป ตอนนี้ยังใช้แอปได้โดยไม่ล็อกอิน</p>
          <button type="button" className="fit-account-button" onClick={handleSignIn}>
            <LogIn size={16} /> เข้าสู่ระบบด้วย Google
          </button>
        </>
      )}
      {ready && user && (
        <>
          <p>เข้าสู่ระบบอยู่ในชื่อ <b>{displayName || 'ผู้เล่น'}</b></p>
          <button type="button" className="fit-account-button secondary" onClick={handleSignOut}>
            <LogOut size={16} /> ออกจากระบบ
          </button>
        </>
      )}
      {error && <p className="fit-account-error" role="alert">{error}</p>}
    </section>
  )
}
