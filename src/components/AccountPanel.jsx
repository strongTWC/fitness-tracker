import { useState } from 'react'
import { LogIn, LogOut, Pencil } from 'lucide-react'
import { authAvailable, signOut } from '../lib/auth'
import { useProfile } from '../lib/ProfileProvider.jsx'
import ProfileEditor from './ProfileEditor'
import SignUp from './SignUp'
import '../account-panel.css'

export default function AccountPanel({ compactIdentity = false }) {
  const { user, ready, profile, displayName, avatarUrl, updateProfile } = useProfile()
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const [showSignUp, setShowSignUp] = useState(false)

  // ไม่แสดงอะไรเลยถ้ายังไม่ได้ตั้งค่า Supabase (ยังไม่มีบริการออนไลน์ให้ล็อกอิน)
  if (!authAvailable) return null

  async function handleSignOut() {
    setError('')
    setEditing(false)
    const { error: signOutError } = await signOut()
    if (signOutError) setError('ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง')
  }

  const name = displayName || 'ผู้เล่น'

  return (
    <section className="fit-account-panel" aria-labelledby="account-title">
      <h2 id="account-title">บัญชี</h2>
      {!ready && <p>กำลังตรวจสอบการเข้าสู่ระบบ...</p>}
      {ready && !user && !showSignUp && (
        <>
          <p>เข้าสู่ระบบด้วย Google เพื่อเช็คอิน เก็บคะแนนในบัญชี และเล่นกับเพื่อนในกลุ่ม (ดูแผนที่ยิมและ Gym Guide ได้โดยไม่ต้องล็อกอิน)</p>
          <button type="button" className="fit-account-button" onClick={() => setShowSignUp(true)}>
            <LogIn size={16} /> เข้าสู่ระบบด้วย Google
          </button>
        </>
      )}
      {ready && !user && showSignUp && (
        <SignUp onSkip={() => setShowSignUp(false)} />
      )}
      {ready && user && (
        <>
          {compactIdentity ? <p className="fit-account-status">เข้าสู่ระบบแล้ว</p> : <div className="fit-account-identity">
            {avatarUrl
              ? <img src={avatarUrl} alt="" className="fit-account-avatar" />
              : <span className="fit-account-avatar fit-account-avatar-initial" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>}
            <p>เข้าสู่ระบบอยู่ในชื่อ <b>{name}</b></p>
          </div>}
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
              onSaved={updateProfile}
            />
          )}
        </>
      )}
      {error && <p className="fit-account-error" role="alert">{error}</p>}
    </section>
  )
}
