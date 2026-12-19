import { useEffect, useRef, useState } from 'react'
import Cropper from 'react-easy-crop'
import { Check, ImagePlus, X } from 'lucide-react'
import { cropToJpegBlob } from '../lib/cropImage'
import {
  NAME_MAX,
  cleanDisplayName,
  removeAvatarFile,
  updateDisplayName,
  uploadAvatar,
} from '../lib/profile'

const RATIOS = [
  { label: '1:1', value: 1 },
  { label: '4:5', value: 4 / 5 },
  { label: '3:4', value: 3 / 4 },
  { label: '16:9', value: 16 / 9 },
]
const MAX_FILE_BYTES = 10 * 1024 * 1024
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export default function ProfileEditor({ userId, displayName, avatarPath, onSaved }) {
  const [name, setName] = useState(displayName || '')
  const [nameStatus, setNameStatus] = useState('')
  const [savingName, setSavingName] = useState(false)

  const [imageSrc, setImageSrc] = useState(null)
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [aspect, setAspect] = useState(1)
  const [croppedPixels, setCroppedPixels] = useState(null)
  const [avatarStatus, setAvatarStatus] = useState('')
  const [savingAvatar, setSavingAvatar] = useState(false)
  const fileInput = useRef(null)

  useEffect(() => {
    return () => {
      if (imageSrc) URL.revokeObjectURL(imageSrc)
    }
  }, [imageSrc])

  async function handleSaveName(event) {
    event.preventDefault()
    const { name: cleaned, error } = cleanDisplayName(name)
    if (error) {
      setNameStatus(error)
      return
    }
    setSavingName(true)
    setNameStatus('')
    const { error: saveError } = await updateDisplayName(userId, cleaned)
    setSavingName(false)
    if (saveError) {
      setNameStatus('บันทึกชื่อเล่นไม่สำเร็จ กรุณาลองอีกครั้ง')
      return
    }
    setNameStatus('บันทึกชื่อเล่นแล้ว')
    onSaved?.({ display_name: cleaned })
  }

  function handlePickFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setAvatarStatus('รองรับเฉพาะไฟล์ JPG, PNG หรือ WebP')
      return
    }
    if (file.size > MAX_FILE_BYTES) {
      setAvatarStatus('ไฟล์ใหญ่เกิน 10 MB กรุณาเลือกรูปที่เล็กกว่านี้')
      return
    }
    setAvatarStatus('')
    setCrop({ x: 0, y: 0 })
    setZoom(1)
    setCroppedPixels(null)
    setImageSrc(URL.createObjectURL(file))
  }

  function cancelAvatar() {
    setImageSrc(null)
    setCroppedPixels(null)
    setAvatarStatus('')
  }

  async function handleSaveAvatar() {
    if (!imageSrc || !croppedPixels) return
    setSavingAvatar(true)
    setAvatarStatus('')
    try {
      const blob = await cropToJpegBlob(imageSrc, croppedPixels)
      const { path, error } = await uploadAvatar(userId, blob)
      if (error) {
        setAvatarStatus('อัปโหลดรูปไม่สำเร็จ กรุณาลองอีกครั้ง')
        return
      }
      await removeAvatarFile(avatarPath)
      setImageSrc(null)
      setAvatarStatus('เปลี่ยนรูปโปรไฟล์แล้ว')
      onSaved?.({ avatar_path: path })
    } catch {
      setAvatarStatus('ตัดรูปไม่สำเร็จ ลองเลือกรูปอีกครั้ง')
    } finally {
      setSavingAvatar(false)
    }
  }

  return (
    <div className="fit-profile-editor">
      <form className="fit-profile-name-form" onSubmit={handleSaveName}>
        <label htmlFor="profile-name">ชื่อเล่น</label>
        <div className="fit-profile-name-row">
          <input
            id="profile-name"
            type="text"
            value={name}
            maxLength={NAME_MAX}
            onChange={(event) => setName(event.target.value)}
            autoComplete="nickname"
          />
          <button type="submit" className="fit-account-button" disabled={savingName}>
            <Check size={16} /> บันทึก
          </button>
        </div>
        {nameStatus && <p className="fit-profile-status" role="status">{nameStatus}</p>}
      </form>

      <div className="fit-profile-avatar-section">
        <p className="fit-profile-label">รูปโปรไฟล์</p>
        {!imageSrc && (
          <button type="button" className="fit-account-button secondary" onClick={() => fileInput.current?.click()}>
            <ImagePlus size={16} /> เลือกรูป
          </button>
        )}
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPTED_TYPES.join(',')}
          onChange={handlePickFile}
          hidden
        />

        {imageSrc && (
          <>
            <div className="fit-profile-crop-box">
              <Cropper
                image={imageSrc}
                crop={crop}
                zoom={zoom}
                aspect={aspect}
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropComplete={(_area, pixels) => setCroppedPixels(pixels)}
              />
            </div>
            <div className="fit-profile-ratio-row" role="group" aria-label="สัดส่วนรูป">
              {RATIOS.map((ratio) => (
                <button
                  key={ratio.label}
                  type="button"
                  className={`fit-ratio-chip ${aspect === ratio.value ? 'active' : ''}`}
                  aria-pressed={aspect === ratio.value}
                  onClick={() => setAspect(ratio.value)}
                >
                  {ratio.label}
                </button>
              ))}
            </div>
            <label className="fit-profile-label" htmlFor="profile-zoom">ซูม</label>
            <input
              id="profile-zoom"
              type="range"
              min="1"
              max="3"
              step="0.01"
              value={zoom}
              onChange={(event) => setZoom(Number(event.target.value))}
            />
            {aspect !== 1 && (
              <p className="fit-profile-status">รูปโปรไฟล์จะแสดงเป็นวงกลม ส่วนนอกวงกลมจะถูกตัดในหน้าแสดงผล</p>
            )}
            <div className="fit-profile-name-row">
              <button type="button" className="fit-account-button" onClick={handleSaveAvatar} disabled={savingAvatar || !croppedPixels}>
                <Check size={16} /> {savingAvatar ? 'กำลังบันทึก...' : 'บันทึกรูป'}
              </button>
              <button type="button" className="fit-account-button secondary" onClick={cancelAvatar} disabled={savingAvatar}>
                <X size={16} /> ยกเลิก
              </button>
            </div>
          </>
        )}
        {avatarStatus && <p className="fit-profile-status" role="status">{avatarStatus}</p>}
      </div>
    </div>
  )
}
