import { useRef, useState } from 'react'
import { AlertTriangle, Check, ChevronRight, Link2, Loader2, LogOut, Pencil, Trash2, Users } from 'lucide-react'
import { renameGroup, deleteGroup, leaveGroup } from '../lib/fitcheckApi'

// The immutable group id and current name are captured by the keyed parent.
export default function GroupManagement({ group, isOwner, onBack, onChanged, onRotate, rotating, rotateError, busy, setBusy }) {
  const [mode, setMode] = useState('settings')
  const [name, setName] = useState(group.name)
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  const action = mode === 'rename' ? renameGroup : mode === 'delete' ? deleteGroup : leaveGroup
  const valid = mode === 'rename' ? name.trim().length > 0 && name.trim().length <= 40 && name.trim() !== group.name
    : mode === 'delete' ? confirm === group.name : mode === 'leave'

  function open(next) { setError(''); setConfirm(''); setName(group.name); setMode(next) }
  async function submit(event) {
    event.preventDefault()
    if (!valid || busy || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    const { data, error: failure } = await action(group.id, mode === 'rename' ? name.trim() : confirm)
    inFlight.current = false
    setBusy(false)
    if (failure) { setError(failure.message); return }
    if (data?.group_id !== group.id) { setError('ยังยืนยันผลไม่ได้ กรุณาโหลดกลุ่มใหม่'); return }
    onChanged(mode, group.id)
  }
  if (mode === 'settings') return <div className="gm-content">
    <div className="gm-profile"><span className="gl-group-icon"><Users size={22}/></span><div><b>{group.name}</b><small>{isOwner ? 'เจ้าของกลุ่ม' : 'สมาชิกกลุ่ม'} · กลุ่มส่วนตัว</small></div></div>
    {isOwner && <>
      <button className="gm-action" type="button" onClick={() => open('rename')}><Pencil size={20}/><span><b>เปลี่ยนชื่อกลุ่ม</b><small>สมาชิกและคะแนนยังอยู่เหมือนเดิม</small></span><ChevronRight size={18}/></button>
      <button className="gm-action" type="button" onClick={onRotate} disabled={rotating}><Link2 size={20}/><span><b>สร้างลิงก์เชิญใหม่</b><small>ลิงก์เก่าจะใช้ไม่ได้</small></span>{rotating ? <Loader2 className="gl-spin" size={18}/> : <ChevronRight size={18}/>}</button>
      {rotateError && <p className="gl-error" role="alert">{rotateError}</p>}
      <small className="gm-label">การเปลี่ยนแปลงถาวร</small>
    </>}
    <button className="gm-action gm-danger" type="button" disabled={rotating} onClick={() => open(isOwner ? 'delete':'leave')}>{isOwner ? <Trash2 size={20}/> : <LogOut size={20}/>}<span><b>{isOwner ? 'ลบกลุ่ม' : 'ออกจากกลุ่ม'}</b><small>{isOwner ? 'เฉพาะเจ้าของกลุ่มเท่านั้น' : 'ไม่ลบกลุ่มของเพื่อน'}</small></span><ChevronRight size={18}/></button>
    <p className="gm-note"><Check size={17}/> คะแนนและประวัติเช็คอินส่วนตัวจะไม่ถูกลบ</p>
    <button className="gl-btn gl-btn-ghost" type="button" onClick={onBack} disabled={rotating}>ย้อนกลับ</button>
  </div>
  return <form className="gm-content gl-form" onSubmit={submit}>
    <div className={mode === 'rename' ? 'gm-heading' : 'gm-heading gm-danger'}>{mode !== 'rename' && <AlertTriangle size={24}/>}<h4>{mode === 'rename' ? 'เปลี่ยนชื่อกลุ่ม' : mode === 'delete' ? 'ลบ '+group.name+'?' : 'ออกจาก '+group.name+'?'}</h4></div>
    {mode === 'rename' ? <label>ชื่อใหม่<input required maxLength={40} value={name} onChange={e=>setName(e.target.value)} disabled={busy}/></label> : <>
      <p>{mode === 'delete' ? 'การลบกลุ่มเป็นการดำเนินการถาวร ไม่สามารถย้อนกลับได้' : 'คุณจะไม่เห็นอันดับของกลุ่มนี้ หากต้องการกลับเข้าร่วม ต้องใช้คำเชิญที่ยังไม่หมดอายุ'}</p>
      <div className="gm-summary">{mode === 'delete' && <><p>× กลุ่มและสิทธิ์สมาชิกในกลุ่มนี้จะถูกลบ</p><p>× ลิงก์เชิญเดิมจะใช้ไม่ได้อีก</p></>}<p className="gm-note"><Check size={16}/> คะแนนและประวัติเช็คอินของทุกคนยังอยู่</p></div>
      {mode === 'delete' && <label>พิมพ์ชื่อกลุ่ม {group.name} เพื่อยืนยัน<input required maxLength={40} value={confirm} onChange={e=>setConfirm(e.target.value)} autoComplete="off" disabled={busy}/></label>}
    </>}
    {error && <p className="gl-error" role="alert">{error}</p>}
    <div className="gm-buttons"><button type="button" className="gl-btn gl-btn-ghost" onClick={()=>open('settings')} disabled={busy}>ยกเลิก</button><button type="submit" className={'gl-btn '+(mode==='rename'?'gl-primary':'gm-danger-submit')} disabled={!valid || busy}>{busy ? 'กำลังดำเนินการ…' : mode==='rename'?'บันทึกชื่อ':mode==='delete'?'ลบกลุ่มถาวร':'ยืนยันออกจากกลุ่ม'}</button></div>
  </form>
}
