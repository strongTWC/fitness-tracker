import { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react'
import { Check, MapPin, Search, X, LocateFixed, Plus, ChevronRight } from 'lucide-react'
import official from '../data/gym-official-candidates.json'
import osm from '../data/gym-osm-bangkok.json'
import transit from '../data/gym-transit-candidates.json'
import { mergeGymDirectory } from '../lib/transitGyms.js'
import { filterDirectory, validateSuggestion, GYM_SUGGESTION_KEY, validCoordinates } from '../lib/nearbyGym'
import '../gym-branch-sheet.css'

const BRANDS = ['ทั้งหมด', 'Fitness First', 'Jetts', 'PLAY Fitness', 'GYMX', 'Anytime Fitness', 'อื่น ๆ']
const blankForm = {name:'',address:'',lat:'',lng:''}

export default function GymBranchSheet({
  open, onClose, onSelect, selectedGymId, recentVisible, otherVisible, brand, search,
  setBrand, setSearch, gymOptionText, position, onLocate, locating, locationNotice, initialAdd=false, recentLabel = 'สาขาที่ไปล่าสุด', id = 'gym-branch-sheet',
}) {
  const dialogRef = useRef(null)
  const titleRef = useRef(null)
  const searchRef = useRef(null)
  const backdropStart = useRef(false)
  const [mode,setMode]=useState('all')
  const [limit,setLimit]=useState(24)
  const [form,setForm]=useState(null)
  const [formNotice,setFormNotice]=useState('')
  const [proposals,setProposals]=useState(()=>{
    try {const saved=JSON.parse(localStorage.getItem(GYM_SUGGESTION_KEY)||'[]');return Array.isArray(saved)?saved.filter(x=>x&&typeof x.id==='string'&&x.id.startsWith('local-')&&typeof x.name==='string'&&typeof x.address==='string').map(x=>({id:x.id,name:x.name,address:x.address,lat:typeof x.lat==='number'?x.lat:null,lng:typeof x.lng==='number'?x.lng:null,brand:'อื่น ๆ',source:'local',status:'pending',registered:false})):[]} catch{return []}
  })
  // Only original or active server rows are selectable; discovery rows stay pending.
  const registered = useMemo(()=>[...recentVisible,...otherVisible].map(g=>({...g,registered:true})),[recentVisible,otherVisible])
  const directory=useMemo(()=>filterDirectory(mergeGymDirectory(registered,official,osm,transit,proposals),{search,brand,mode,position}),[registered,proposals,search,brand,mode,position])
  const resultCount=directory.length
  const hasFilters = Boolean(search.trim()) || brand !== BRANDS[0] || mode!=='all'
  useEffect(()=>{setLimit(24)},[mode,search,brand])
  useEffect(()=>{if(!open){setForm(null);setFormNotice('')}else if(initialAdd){setForm({...blankForm});setFormNotice('')}},[open,initialAdd])
  function startForm(gym) {
    setForm(gym?{name:gym.name,address:gym.address??'',lat:gym.lat??'',lng:gym.lng??'',sourceId:gym.id,source:gym.source}: {...blankForm})
    setFormNotice('')
    requestAnimationFrame(()=>dialogRef.current?.querySelector('[name="gym-name"]')?.focus())
  }
  function submitProposal(e) {
    e.preventDefault()
    const sourceGym=transit.find(g=>g.id===form.sourceId) ?? (form.source==='osm'?osm.find(g=>g.id===form.sourceId):null)
    const validated=validateSuggestion(sourceGym?{...form,lat:sourceGym.lat,lng:sourceGym.lng}:form)
    if(validated.error){setFormNotice(validated.error);return}
    const name=validated.name.toLocaleLowerCase()
    if(proposals.some(x=>x.name.toLocaleLowerCase()===name && x.address===validated.address)){setFormNotice('มีคำขอนี้ในเครื่องแล้ว');return}
    const item={...validated,id:'local-'+crypto.randomUUID(),brand:'อื่น ๆ',source:'local',status:'pending',sourceId:form.sourceId??null}
    try {
      const next=[item,...proposals]
      localStorage.setItem(GYM_SUGGESTION_KEY,JSON.stringify(next))
      setProposals(next);setForm(null);setFormNotice('บันทึกคำขอไว้ในเครื่องนี้แล้ว ยังไม่ได้ส่งให้ผู้ดูแล')
      setMode('all');setBrand('ทั้งหมด');setSearch('')
    } catch {setFormNotice('บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง')}
  }

  useLayoutEffect(() => {
    if (!open) return
    const dialog = dialogRef.current
    const body = document.body
    const active = document.activeElement
    // Safari may not focus a button when it is tapped; find the configured trigger if so.
    const trigger = active && active !== body && active !== document.documentElement
      ? active
      : document.querySelector('button[aria-controls="' + CSS.escape(id) + '"]')
    const x = window.scrollX
    const y = window.scrollY
    const saved = Object.fromEntries(
      ['position', 'top', 'left', 'right', 'width', 'overflow'].map((key) => [key, body.style[key]])
    )
    // A fixed body also stops touch scroll behind the dialog on iOS Safari.
    Object.assign(body.style, {
      position: 'fixed', top: '-' + y + 'px', left: '-' + x + 'px', right: '0',
      width: '100%', overflow: 'hidden',
    })
    // Shift the overlay above the software keyboard without focusing the search on open.
    const viewport = window.visualViewport
    const updateViewport = () => {
      if (!viewport) return
      dialog.style.setProperty('--gbs-viewport-top', viewport.offsetTop + 'px')
      dialog.style.setProperty('--gbs-viewport-height', viewport.height + 'px')
      dialog.dataset.compact = String(viewport.height < 390)
    }
    updateViewport()
    viewport?.addEventListener('resize', updateViewport)
    viewport?.addEventListener('scroll', updateViewport)
    if (!dialog.open) dialog.showModal()
    titleRef.current.focus({ preventScroll: true })

    return () => {
      viewport?.removeEventListener('resize', updateViewport)
      viewport?.removeEventListener('scroll', updateViewport)
      if (dialog.open) dialog.close()
      Object.assign(body.style, saved)
      window.scrollTo({ left: x, top: y, behavior: 'instant' })
      if (trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true })
      }
    }
  }, [open, id])

  function trapTab(event) {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
      return
    }
    if (event.key !== 'Tab') return
    const items = dialogRef.current.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href], textarea:not([disabled])')
    if (!items.length) return
    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement
    if (active === titleRef.current || !dialogRef.current.contains(active) ||
        (event.shiftKey ? active === first : active === last)) {
      event.preventDefault()
      const next = event.shiftKey ? last : first
      next.focus()
    }
  }

  function renderGroup(heading, items) {
    if (!items.length) return null
    return <section className="gbs-group">
      {heading && <h3>{heading}</h3>}
      <ul>{items.map(gym=>{
        const selected=gym.registered&&gym.id===selectedGymId
        const distance=gym.distance==null?'':gym.distance<1?Math.round(gym.distance*1000)+' ม.':gym.distance.toFixed(1)+' กม.'
        return <li key={gym.id}>
          {gym.registered ? <button type="button" className="gbs-option" aria-pressed={selected} onClick={()=>onSelect(gym)}>
            <MapPin className="gbs-pin" size={18} aria-hidden="true"/>
            <span className="gbs-option-copy"><strong>{gym.name}</strong><span>{gym.address}</span><span className="gbs-registered-label">รองรับเช็คอิน {distance&&' · '+distance}</span></span>
            {selected?<Check className="gbs-check" size={20} aria-hidden="true"/>:<ChevronRight size={16} aria-hidden="true"/>}
          </button> : <div className="gbs-candidate">
            <MapPin size={18} className="gbs-pin" aria-hidden="true"/>
            <span className="gbs-option-copy"><strong>{gym.name}</strong><span>{gym.address}</span>
              <span>{distance?'ประมาณ '+distance:'ยังไม่มีพิกัด'} · {gym.source==='osm'?'OpenStreetMap':gym.source==='official'?'รายชื่อทางการ':gym.source==='directory'?'ไดเรกทอรีสถานที่':'คำขอในเครื่อง'}</span>
              <span className="gbs-pending-label">รอตรวจสอบ · ยังเช็คอินไม่ได้</span>{gym.coordinateSourceUrl&&<span><a className="gbs-evidence-link" href={gym.coordinateSourceUrl} target="_blank" rel="noopener noreferrer" aria-label={'แหล่งพิกัด '+gym.name}>แหล่งพิกัด{gym.positionKind==='building'?' (อาคาร)':''}</a></span>}</span>
            {gym.source!=='local'&&<button type="button" className="gbs-propose" onClick={()=>startForm(gym)} aria-label={'เสนอข้อมูล '+gym.name}><Plus size={15} aria-hidden="true"/></button>}
          </div>}
        </li>
      })}</ul>
    </section>
  }
  const lockedSource=Boolean(form && (form.source==='osm'||transit.some(g=>g.id===form.sourceId)) && validCoordinates(form.lat,form.lng))
  const visible=directory.slice(0,limit)
  const registeredVisible=visible.filter(g=>g.registered)
  const candidateVisible=visible.filter(g=>!g.registered)

  return (
    <dialog
      ref={dialogRef}
      id={id}
      className="fit-branch-sheet"
      aria-labelledby={id + '-title'}
      aria-describedby={id + '-hint'}
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onKeyDown={trapTab}
      onPointerDown={(event) => { backdropStart.current = event.target === event.currentTarget }}
      onClick={(event) => {
        if (backdropStart.current && event.target === event.currentTarget) onClose()
        backdropStart.current = false
      }}
    >
      <div className="gbs-panel">
        <div className="gbs-controls">
          <header className="gbs-header">
            <div>
              <h2 ref={titleRef} tabIndex={-1} id={id + '-title'}>ค้นหายิม</h2>
              <p id={id + '-hint'}>ค้นหาจากทุกแบรนด์ · ระบบยังตรวจพิกัดก่อนให้แต้ม</p>
            </div>
            <button type="button" className="gbs-close" aria-label="ปิดตัวเลือกสาขา" onClick={onClose}>
              <X size={20} aria-hidden="true" />
            </button>
          </header>
          {!form&&<>
          <label className="gbs-search">
            <Search size={18} aria-hidden="true"/>
            <input ref={searchRef} type="search" placeholder="ชื่อยิม / ห้าง / เขต / BTS / MRT"
              aria-label="ค้นหาชื่อสาขาหรือที่อยู่" value={search} onChange={e=>setSearch(e.target.value)}/>
          </label>
          <div className="gbs-modes" role="group" aria-label="แสดงยิม">
            <button type="button" aria-pressed={mode==='nearby'} onClick={()=>{setMode('nearby');if(!position)onLocate?.()}}><LocateFixed size={15}/> ใกล้ฉัน</button>
            <button type="button" aria-pressed={mode==='all'} onClick={()=>setMode('all')}>ทั้งหมด</button>
            <button type="button" aria-pressed={mode==='registered'} onClick={()=>setMode('registered')}>เช็คอินได้</button>
          </div>
          <div className="gbs-brands" role="group" aria-label="กรองตามแบรนด์ยิม">{BRANDS.map(value=>
            <button key={value} type="button" aria-pressed={brand===value} onClick={()=>setBrand(value)}>{value==='ทั้งหมด'?'ทุกแบรนด์':value}</button>
          )}</div>
          <div className="gbs-result-count">
            <span role="status">{locating?'กำลังค้นหาตำแหน่ง…':'พบ '+resultCount+' รายการ'}{mode==='nearby'&&position?' ใน 10 กม.':''}</span>
            <button type="button" className="gbs-reset" disabled={!hasFilters} onClick={()=>{setSearch('');setBrand(BRANDS[0]);setMode('all');searchRef.current?.focus()}}>ล้างตัวกรอง</button>
          </div>
          </>}
        </div>
        <div className="gbs-results">
          {form?<form className="gbs-form" onSubmit={submitProposal} noValidate>
            <h3>เสนอเพิ่มยิม / ยืนยันพิกัด</h3>
            <p>บันทึกคำขอในอุปกรณ์นี้เท่านั้น (Preview) ยังไม่ส่งข้อมูลหรือให้แต้ม</p>
            <label>ชื่อยิม<input name="gym-name" required maxLength={120} value={form.name} onChange={e=>{setForm({...form,name:e.target.value});setFormNotice('')}}/></label>
            <label>ที่อยู่ / เขต / จังหวัด<input required maxLength={200} value={form.address} onChange={e=>{setForm({...form,address:e.target.value});setFormNotice('')}}/></label>
            {lockedSource ? <>
              <label>พิกัดจากแหล่งอ้างอิง (อ่านอย่างเดียว)
                <input aria-label={form.source==='osm'?'พิกัดจาก OpenStreetMap':'พิกัดจากแหล่งอ้างอิง'} readOnly value={form.lat+', '+form.lng}/></label>
              <p>พิกัดจากข้อมูลแผนที่ ไม่ใช่ตำแหน่งมือถือ ผู้ใช้แก้ไขไม่ได้</p>
            </> : <>
              <p>ค้นหายิมบนแผนที่ แล้วคัดลอกพิกัดของสถานที่จริง (ไม่ใช่ตำแหน่งมือถือ)</p>
              <label>Latitude ของยิม (จำเป็น)<input name="gym-lat" required inputMode="decimal" value={form.lat} onChange={e=>{setForm({...form,lat:e.target.value});setFormNotice('')}}/></label>
              <label>Longitude ของยิม (จำเป็น)<input name="gym-lng" required inputMode="decimal" value={form.lng} onChange={e=>{setForm({...form,lng:e.target.value});setFormNotice('')}}/></label>
            </>}
            <p className="gbs-review-note">สถานะ: รอตรวจสอบก่อนเปิดให้เช็คอิน · ไม่มีแต้มจากคำขอนี้</p>
            {formNotice&&<p role="status">{formNotice}</p>}
            <div className="gbs-form-actions"><button type="button" onClick={()=>{setForm(null);setFormNotice('')}}>ย้อนกลับ</button><button type="submit" className="gbs-primary">บันทึกคำขอ</button></div>
          </form>:<>
            {formNotice&&<p className="gbs-local-notice" role="status">{formNotice}</p>}
            {mode==='nearby'&&!position?<p className="gbs-empty">{locating?'รอ GPS…':locationNotice||'อนุญาตตำแหน่งเพื่อค้นหายิมใกล้คุณ'} <button type="button" disabled={locating} onClick={onLocate}>ลองอีกครั้ง</button></p>:
              mode==='nearby'?renderGroup('ใกล้คุณที่สุด · ระยะทางเส้นตรง',visible):<>
                {renderGroup('สาขาที่รองรับเช็คอิน',registeredVisible)}
                {renderGroup('ค้นพบยิมใหม่ · รอตรวจสอบ',candidateVisible)}
              </>}
            {resultCount===0&&mode!=='nearby'&&<p className="gbs-empty">ไม่พบสาขาที่ตรงกับตัวกรอง ลองเปลี่ยนคำค้นหรือเพิ่มยิมใหม่</p>}
            {resultCount===0&&mode==='nearby'&&position&&<p className="gbs-empty">ไม่พบยิมที่มีพิกัดในรัศมี 10 กม. ลองค้นทั้งหมดหรือเพิ่มยิมใหม่</p>}
            {resultCount>limit&&<button type="button" className="gbs-more" onClick={()=>setLimit(limit+24)}>แสดงเพิ่ม</button>}
          </>}
          <p className="gbs-attribution">ข้อมูลรายชื่อแบรนด์ 25–28 ธ.ค. 2026 · ข้อมูลแผนที่พื้นที่กรุงเทพฯ/ปริมณฑล: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors (ODbL)</a> · พิกัดยังไม่รับรองสำหรับเช็คอิน</p>
        </div>
        {!form&&<div className="gbs-footer"><button type="button" className="gbs-primary" onClick={()=>startForm(null)}><Plus size={17}/> เพิ่มยิมใหม่</button><small className="gbs-source-footer"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a> · รายชื่อใหม่ยังรอตรวจสอบ</small></div>}
      </div>
    </dialog>
  )
}
