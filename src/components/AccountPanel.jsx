import { useEffect, useState } from 'react'
import { LogIn, LogOut, Pencil } from 'lucide-react'
import {
  authAvailable,
  getCurrentUser,
  onAuthChange,
  signInWithGoogle,
  signOut,
} from '../lib/auth'
import { avatarPublicUrl, fetchProfile } from '../lib/profile'
import ProfileEditor from './ProfileEditor'
import '../account-panel.css'

export default function AccountPanel() {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [ready, setReady] = useState(!authAvailable)
  const [editing, setEditing] = useState(false)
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
      setProfile(null)
      return undefined
    }
    fetchProfile(user.id).then((data) => {
      if (active) setProfile(data)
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
    setEditing(false)
    const { error: signOutError } = await signOut()
    if (signOutError) setError('ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง')
  }

  function handleSaved(changes) {
    setProfile((current) => ({ ...current, ...changes }))
  }

  const name = profile?.display_name || 'ผู้เล่น'
  const avatarUrl = avatarPublicUrl(profile?.avatar_path)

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
          <div className="fit-account-identity">
            {avatarUrl
              ? <img src={avatarUrl} alt="" className="fit-account-avatar" />
              : <span className="fit-account-avatar fit-account-avatar-initial" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>}
            <p>เข้าสู่ระบบอยู่ในชื่อ <b>{name}</b></p>
          </div>
          <div className="fit-account-actions">
            <button type="button" className="fit-account-button secondary" onClick={() => setEditing((value) => !value)}>
              <Pencil size={16} /> {editing ? 'ปิดการแก้ไข' : 'แก้ไขโปรไฟล์'}
            </button>
            <button type="button" className="fit-account-button secondary" onClick={handleSignOut}>
              <LogOut size={16} /> ออกจากระบบ
            </button>
          </div>
          {editing && profile && (
            <ProfileEditor
              userId={user.id}
              displayName={profile.display_name}
              avatarPath={profile.avatar_path}
              onSaved={handleSaved}
            />
          )}
        </>
      )}
      {error && <p className="fit-account-error" role="alert">{error}</p>}
    </section>
  )
}
