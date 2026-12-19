import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { authAvailable, getCurrentUser, onAuthChange } from './auth'
import { avatarPublicUrl, fetchProfile } from './profile'

// แหล่งข้อมูลโปรไฟล์กลาง ให้หน้าโปรไฟล์ แถบบน และ leaderboard ใช้ชุดเดียวกัน
const ProfileContext = createContext(null)

export function ProfileProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [ready, setReady] = useState(!authAvailable)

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

  const updateProfile = useCallback((changes) => {
    setProfile((current) => ({ ...current, ...changes }))
  }, [])

  const value = useMemo(() => ({
    user,
    ready,
    profile,
    displayName: profile?.display_name || null,
    avatarUrl: avatarPublicUrl(profile?.avatar_path),
    updateProfile,
  }), [user, ready, profile, updateProfile])

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
}

export function useProfile() {
  const value = useContext(ProfileContext)
  if (!value) throw new Error('useProfile ต้องอยู่ใน ProfileProvider')
  return value
}
