import { useEffect, useMemo, useRef, useState } from 'react'
import { getExerciseImages } from './lib/exerciseImages'
import {
  Activity,
  Bike,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Flame,
  HeartPulse,
  Grid2X2,
  Maximize2,
  ListChecks,
  ChevronDown,
  MoveRight,
  Search,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from 'lucide-react'
import './gym-guide-base.css'
import './gym-guide-picker.css'
import './gym-guide-focus.css'
import chestImg from './assets/guide/chest.png'
import shouldersImg from './assets/guide/shoulders.png'
import backImg from './assets/guide/back.png'
import bicepsImg from './assets/guide/biceps.png'
import legsImg from './assets/guide/legs-calves.png'
import absImg from './assets/guide/abs.png'
import cardioImg from './assets/guide/cardio.png'
import yogaImg from './assets/guide/yoga.png'

// Home shows all 8 groups in this order (muscle groups + Cardio + Class/Yoga).
const HOME_ORDER = ['chest', 'shoulders', 'back', 'arms', 'legs', 'abs', 'cardio', 'class']

function LoadableImage({ src, alt, className }: { src: string; alt: string; className: string }) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading')
  return (
    <div className={`gg-img-frame is-${status}`}>
      {status !== 'error' && (
        <img
          className={className}
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setStatus('loaded')}
          onError={() => setStatus('error')}
        />
      )}
      {status === 'loading' && <span className="gg-img-skeleton" aria-hidden="true" />}
      {status === 'error' && <div className="gg-img-error">ภาพโหลดไม่สำเร็จ</div>}
    </div>
  )
}

const groupImages: Record<string, string> = {
  chest: chestImg,
  shoulders: shouldersImg,
  back: backImg,
  arms: bicepsImg,
  legs: legsImg,
  abs: absImg,
  cardio: cardioImg,
  class: yogaImg,
}

export interface GuideSection {
  id: string
  label: string
  zone: string
  exercises: string[]
  tips: string[]
}

export interface GuideCategory {
  id: string
  label: string
  group: 'muscle' | 'activity'
  icon: typeof Dumbbell
  sections: GuideSection[]
}

const categories: GuideCategory[] = [
  {
    id: 'chest',
    label: 'อก',
    group: 'muscle',
    icon: Dumbbell,
    sections: [
      {
        id: 'upper-chest',
        label: 'อกบน (Upper Chest)',
        zone: 'upperChest',
        exercises: ['Incline Dumbbell Press — 3 × 8–12', 'Incline Push-up — 3 × 10–15'],
        tips: [
          'ปรับม้านั่งเอียงประมาณ 15–30° และเก็บสะบัก',
          'ลดน้ำหนักลงอย่างควบคุม ไม่เด้งดัมเบลที่อก',
          'หยุดเมื่อรู้สึกเจ็บแปลบที่หัวไหล่',
        ],
      },
      {
        id: 'lower-chest',
        label: 'อกล่าง (Lower Chest)',
        zone: 'lowerChest',
        exercises: ['Decline Push-up — 3 × 8–15', 'Chest Dip — 3 × 6–10'],
        tips: [
          'เอนตัวไปข้างหน้าเล็กน้อยระหว่างดัน',
          'รักษาหัวไหล่ให้ต่ำและไม่ยกไหล่เข้าหาหู',
          'ใช้ระยะการเคลื่อนไหวที่ไม่ทำให้ไหล่เจ็บ',
        ],
      },
    ],
  },
  {
    id: 'shoulders',
    label: 'ไหล่',
    group: 'muscle',
    icon: Activity,
    sections: [
      {
        id: 'front-side-delts',
        label: 'ไหล่หน้า/ข้าง (Front/Side Delts)',
        zone: 'frontDelts',
        exercises: ['Dumbbell Shoulder Press — 3 × 8–12', 'Lateral Raise — 3 × 12–15'],
        tips: [
          'เกร็งลำตัวและไม่แอ่นหลัง',
          'ยกแขนในระนาบเฉียงไปด้านหน้าเล็กน้อย',
          'เลือกน้ำหนักที่ไม่ต้องเหวี่ยงตัว',
        ],
      },
      {
        id: 'rear-delts',
        label: 'ไหล่หลัง (Rear Delts)',
        zone: 'rearDelts',
        exercises: ['Face Pull — 3 × 12–15', 'Reverse Fly — 3 × 10–15'],
        tips: [
          'เริ่มจากสะบักและกางแขนอย่างควบคุม',
          'รักษาคอผ่อนคลาย ไม่ยักไหล่',
          'ใช้แรงต้านเบาเพื่อรักษาท่าทาง',
        ],
      },
    ],
  },
  {
    id: 'back',
    label: 'หลัง',
    group: 'muscle',
    icon: MoveRight,
    sections: [
      {
        id: 'upper-back',
        label: 'หลังบน (Upper Back/Lats)',
        zone: 'upperBack',
        exercises: ['Lat Pulldown — 3 × 8–12', 'Seated Cable Row — 3 × 8–12'],
        tips: [
          'ดึงศอกลงหรือไปด้านหลัง ไม่กระชากด้วยมือ',
          'รักษากระดูกสันหลังเป็นกลาง',
          'คืนแขนช้า ๆ เพื่อควบคุมแรงต้าน',
        ],
      },
      {
        id: 'lower-back',
        label: 'หลังล่าง (Lower Back)',
        zone: 'lowerBack',
        exercises: ['Bird Dog — 3 × 8/ข้าง', 'Hip Hinge Drill — 3 × 10'],
        tips: [
          'เคลื่อนไหวจากสะโพกและคงหลังเป็นกลาง',
          'เริ่มโดยไม่ใช้น้ำหนักหนักจนกว่าจะคุมท่าได้นิ่ง',
          'หายใจออกเมื่อออกแรง',
        ],
      },
    ],
  },
  {
    id: 'arms',
    label: 'แขน',
    group: 'muscle',
    icon: Zap,
    sections: [
      {
        id: 'biceps',
        label: 'หน้าแขน (Biceps)',
        zone: 'biceps',
        exercises: ['Dumbbell Bicep Curl — 3 × 10–12', 'Hammer Curl — 3 × 10–12'],
        tips: [
          'ตรึงต้นศอกให้อยู่ข้างลำตัวตลอดการงอ',
          'ลดน้ำหนักลงช้า ๆ 2–3 วินาที',
          'ไม่เหวี่ยงลำตัวช่วยยก',
        ],
      },
      {
        id: 'triceps',
        label: 'หลังแขน (Triceps)',
        zone: 'triceps',
        exercises: ['Cable Tricep Pushdown — 3 × 10–15', 'Overhead Tricep Extension — 3 × 10–12'],
        tips: [
          'เหยียดศอกจนสุดโดยไม่ขยับต้นแขนไปมา',
          'คุมข้อมือให้ตรง ไม่หักข้อมือ',
          'เลือกน้ำหนักที่คุมจังหวะได้ตลอดเซต',
        ],
      },
    ],
  },
  {
    id: 'legs',
    label: 'ขา',
    group: 'muscle',
    icon: Flame,
    sections: [
      {
        id: 'quads-glutes',
        label: 'ต้นขาด้านหน้า & สะโพก (Quads & Glutes)',
        zone: 'quads',
        exercises: ['Goblet Squat — 3 × 8–12', 'Glute Bridge — 3 × 12–15'],
        tips: [
          'ลงน้ำหนักเต็มเท้าและเข่าเปิดตามแนวปลายเท้า',
          'เกร็งหน้าท้องเพื่อพยุงหลังล่าง',
          'ดันขึ้นจากส้นเท้าและสะโพกพร้อมกัน',
        ],
      },
      {
        id: 'hamstrings-calves',
        label: 'ต้นขาด้านหลัง & น่อง (Hamstrings & Calves)',
        zone: 'hamstrings',
        exercises: ['Romanian Deadlift — 3 × 8–12', 'Standing Calf Raise — 3 × 12–15'],
        tips: [
          'ดันสะโพกไปด้านหลังพร้อมคงหลังตรง',
          'หยุดเมื่อรู้สึกตึงที่แฮมสตริงก่อนหลังจะโค้ง',
          'ค้างจุดสูงสุดของน่อง 1 วินาทีก่อนลง',
        ],
      },
    ],
  },
  {
    id: 'abs',
    label: 'Abs',
    group: 'muscle',
    icon: ShieldCheck,
    sections: [
      {
        id: 'core-abs',
        label: 'หน้าท้อง & แกนกลาง (Core & Abs)',
        zone: 'abs',
        exercises: ['Dead Bug — 3 × 8–10/ข้าง', 'Plank — 3 × 30–45 วิ'],
        tips: [
          'กดหลังล่างให้แนบพื้นระหว่างขยับแขนขา',
          'หายใจต่อเนื่อง ไม่กลั้นหายใจค้างนานเกินไป',
          'เน้นคุณภาพการเกร็งมากกว่าจำนวนครั้งเร็ว ๆ',
        ],
      },
    ],
  },
  {
    id: 'cardio',
    label: 'Cardio',
    group: 'activity',
    icon: Bike,
    sections: [
      {
        id: 'cardio-session',
        label: 'คาร์ดิโอ (Cardio)',
        zone: 'cardio',
        exercises: ['Treadmill / Bike Steady State — 20–30 นาที', 'Interval Session — 15–20 นาที'],
        tips: [
          'วอร์มอัป 5 นาทีและคูลดาวน์ 5 นาทีทุกครั้ง',
          'รักษาจังหวะการหายใจให้สม่ำเสมอ',
          'ปรับความหนักให้เหมาะกับระดับความฟิตของวันนั้น',
        ],
      },
    ],
  },
  {
    id: 'class',
    label: 'Class',
    group: 'activity',
    icon: Sparkles,
    sections: [
      {
        id: 'yoga-class',
        label: 'โยคะ (Yoga)',
        zone: 'yoga',
        exercises: ['Sun Salutation Flow — 10–15 นาที', 'Mobility & Stretch — 15–20 นาที'],
        tips: [
          'หายใจเข้า-ออกให้สัมพันธ์กับการเคลื่อนไหว',
          'ขยับเข้าสู่ท่าเท่าที่ร่างกายยืดหยุ่นได้โดยไม่ฝืน',
          'แจ้งครูผู้สอนหากมีอาการบาดเจ็บข้อต่อหรือหลัง',
        ],
      },
    ],
  },
]

export default function Guide({
  variant = 'full',
  initialCategory = null,
  onOpenCategory,
}: {
  variant?: 'home' | 'full'
  initialCategory?: string | null
  onOpenCategory?: (catId: string) => void
}) {
  const isFull = variant === 'full'
  const [query, setQuery] = useState('')
  const [muscleFilter, setMuscleFilter] = useState<string>('all')
  const [selectedKey, setSelectedKey] = useState<string | null>(() => {
    if (!isFull || !initialCategory) return null
    const cat = categories.find((c) => c.id === initialCategory)
    return cat ? `${cat.id}/${cat.sections[0].id}` : null
  })
  const pickerRef = useRef<HTMLDialogElement>(null)
  const detailRef = useRef<HTMLElement>(null)
  const previewRef = useRef<HTMLDialogElement>(null)
  const [preview, setPreview] = useState<{ src: string; alt: string } | null>(null)
  useEffect(() => {
    const dialog = previewRef.current
    if (preview && dialog && !dialog.open) dialog.showModal()
    if (!preview && dialog?.open) dialog.close()
  }, [preview])
  const [exerciseName, setExerciseName] = useState<string | null>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const [activeTile, setActiveTile] = useState(0)

  const q = query.trim().toLowerCase()

  const matchesQuery = (cat: GuideCategory, sec: GuideSection) =>
    !q ||
    cat.label.toLowerCase().includes(q) ||
    sec.label.toLowerCase().includes(q) ||
    sec.exercises.some((ex) => ex.toLowerCase().includes(q)) ||
    sec.tips.some((tip) => tip.toLowerCase().includes(q))

  const pickerItems = useMemo(
    () =>
      categories
        .filter((cat) => cat.group === 'muscle' && (muscleFilter === 'all' || cat.id === muscleFilter))
        .flatMap((cat) => cat.sections.map((sec) => ({ cat, sec })))
        .filter(({ cat, sec }) => matchesQuery(cat, sec)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, muscleFilter],
  )

  const homeCategories = useMemo(
    () =>
      HOME_ORDER.map((id) => categories.find((c) => c.id === id)).filter(
        (cat): cat is GuideCategory => !!cat && cat.sections.some((sec) => matchesQuery(cat, sec)),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query],
  )

  const activityCategories = categories.filter(
    (cat) => cat.group === 'activity' && cat.sections.some((sec) => matchesQuery(cat, sec)),
  )

  const selected = useMemo(() => {
    if (!selectedKey) return null
    const [catId, secId] = selectedKey.split('/')
    const cat = categories.find((c) => c.id === catId)
    const sec = cat?.sections.find((s) => s.id === secId)
    return cat && sec ? { cat, sec } : null
  }, [selectedKey])
  useEffect(() => {
    if (!isFull || !selectedKey || !window.matchMedia('(max-width: 1023px)').matches) return
    const frame = requestAnimationFrame(() => {
      const screen = detailRef.current?.closest('.fit-guide-screen')
      screen?.scrollTo({ top: 0, behavior: 'auto' })
    })
    return () => cancelAnimationFrame(frame)
  }, [isFull, selectedKey])
  const activeEx = selected ? (selected.sec.exercises.find((e) => e === exerciseName) ?? selected.sec.exercises[0]) : null

  function selectSection(catId: string, secId: string) {
    setSelectedKey(`${catId}/${secId}`)
    const section = categories.find((c) => c.id === catId)?.sections.find((s) => s.id === secId)
    const matched = q ? section?.exercises.find((ex) => ex.toLowerCase().includes(q)) : undefined
    setExerciseName(matched ?? null)
    setQuery('')
    pickerRef.current?.close()
  }

  function scrollTrack(direction: 1 | -1) {
    const el = trackRef.current
    if (!el) return
    el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: 'smooth' })
  }

  function onTrackScroll() {
    const el = trackRef.current
    if (!el) return
    const max = el.scrollWidth - el.clientWidth
    if (max <= 0) return setActiveTile(0)
    setActiveTile(Math.round((el.scrollLeft / max) * (homeCategories.length - 1)))
  }

  function renderPicker() {
    return (
      <div className="gg-focus-picker">
        <label className="gym-guide-search" aria-label="ค้นหากล้ามเนื้อ ท่าฝึก หรือคลาส">
        <Search size={16} />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ค้นหากล้ามเนื้อ ท่าฝึก หรือคลาส..."
        />
        {query && (
          <button type="button" className="gym-guide-clear" onClick={() => setQuery('')} aria-label="ล้างคำค้นหา">
            <X size={14} />
          </button>
        )}
      </label>
          <div className="gg-chips" role="group" aria-label="กรองตามกลุ่มกล้ามเนื้อ">
            <button type="button" className={muscleFilter === 'all' ? 'is-active' : ''} aria-pressed={muscleFilter === 'all'} onClick={() => setMuscleFilter('all')}>
              ทั้งหมด
            </button>
            {categories
              .filter((cat) => cat.group === 'muscle')
              .map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={muscleFilter === cat.id ? 'is-active' : ''}
                  aria-pressed={muscleFilter === cat.id}
                  onClick={() => setMuscleFilter(cat.id)}
                >
                  {cat.label}
                </button>
              ))}
          </div>

          <div className="gg-picker-head">
            <h3>กลุ่มกล้ามเนื้อ</h3>
            <span>{pickerItems.length} กลุ่ม</span>
          </div>
          <div className="gg-picker-grid" role="group">
            {pickerItems.map(({ cat, sec }) => {
              const key = `${cat.id}/${sec.id}`
              const isActive = selectedKey === key
              return (
                <button
                  key={key}
                  type="button"
                  className={`gg-picker-card${isActive ? ' is-active' : ''}`}
                  aria-pressed={isActive}
                  onClick={() => selectSection(cat.id, sec.id)}
                >
                  <img className="gg-picker-thumb" src={groupImages[cat.id]} alt="" loading="lazy" decoding="async" />
                  <span className="gg-picker-copy">
                    <span className="gg-picker-name">{sec.label.split(' (')[0]}</span>
                    <span className="gg-picker-en">{sec.label.includes(' (') ? sec.label.split(' (')[1].replace(/\)$/, '') : ''}</span>
                    <span className="gg-picker-tag">{cat.label} · {sec.exercises.length} ท่าฝึก</span>
                  </span>
                  <ChevronRight className="gg-picker-chevron" size={16} aria-hidden="true" />
                </button>
              )
            })}
          </div>
          {!pickerItems.length && <p className="gg-empty">ไม่พบท่าที่ตรงกับคำค้น</p>}

          {activityCategories.length > 0 && (
            <div className="gym-guide-group">
              <h3 className="gym-guide-group-title">กิจกรรม &amp; คลาส</h3>
              <div className="gym-guide-pills" role="group">
                {activityCategories.map((cat) => {
                  const IconComponent = cat.icon
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className="gym-guide-pill"
                      onClick={() => selectSection(cat.id, cat.sections[0].id)}
                    >
                      <IconComponent size={16} strokeWidth={1.75} aria-hidden="true" />
                      <span>{cat.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

      </div>
    )
  }

  function renderDetail() {
    if (!selected || !activeEx) return null
    const images = getExerciseImages(activeEx)
    const [title, dose = ''] = activeEx.split(' — ')
    const isTimed = selected.cat.group === 'activity'
    const exIndex = selected.sec.exercises.indexOf(activeEx)
    function switchExercise(direction: 1 | -1) {
      const next = selected!.sec.exercises[exIndex + direction]
      if (next) setExerciseName(next)
    }
    return (
      <section ref={detailRef} className="gg-focus-detail" aria-label={selected.sec.label}>
        <div className="gg-focus-top">
          {isFull && <button type="button" className="gg-focus-open" onClick={() => pickerRef.current?.showModal()}><Grid2X2 size={17} /> เลือกท่าฝึก <ChevronRight size={15} /></button>}
          <span className="gg-focus-tag">{selected.sec.label}</span>
        </div>
        <div className="gg-focus-heading">
          <h3 aria-live="polite">{title}</h3>
          <div className="gg-focus-switch" aria-label="เปลี่ยนท่าฝึก">
            <button type="button" className="gg-focus-icon" disabled={exIndex === 0} aria-label="ท่าก่อนหน้า" onClick={() => switchExercise(-1)}><ChevronLeft size={19} /></button>
            <span>{exIndex + 1}/{selected.sec.exercises.length}</span>
            <button type="button" className="gg-focus-icon" disabled={exIndex >= selected.sec.exercises.length - 1} aria-label="ท่าถัดไป" onClick={() => switchExercise(1)}><ChevronRight size={19} /></button>
          </div>
        </div>
        <label className="gg-focus-select">
          <span className="gg-visually-hidden">เลือกท่าภายในกลุ่ม</span>
          <select value={activeEx} onChange={(e) => setExerciseName(e.target.value)}>
            {selected.sec.exercises.map((ex) => <option key={ex} value={ex}>{ex.split(' — ')[0]}</option>)}
          </select>
          <ChevronDown size={16} aria-hidden="true" />
        </label>
        <div className="gg-photo-panel gg-focus-photos">
          {images ? (['start', 'finish'] as const).map((step) => {
            const label = step === 'start' ? images.startLabel : images.finishLabel
            const alt = `${title} · ${label}`
            return (
              <button type="button" className="gg-focus-photo" key={`${activeEx}-${step}`} onClick={() => setPreview({src: images[step], alt})} aria-label={`ขยายภาพ ${alt}`}>
                <LoadableImage className="gg-photo-img" src={images[step]} alt={alt} />
                <span className="gg-photo-step">{label} <Maximize2 size={13} aria-hidden="true" /></span>
              </button>
            )
          }) : (['ท่าเริ่มต้น', 'ท่าสุดท้าย'] as const).map((label) => <div className="gg-photo-slot" key={label}><div className="gg-photo-empty">ยังไม่มีรูปท่านี้</div><span>{label}</span></div>)}
        </div>
        <p className="gg-photo-note">ภาพประกอบเบื้องต้น ยังไม่ผ่านการตรวจจากเทรนเนอร์ ใช้ดูท่าโดยประมาณเท่านั้น</p>
        {selected.cat.id === 'class' && <p className="gg-photo-note">ภาพเป็นตัวอย่างบางช่วงของ Flow ไม่ใช่ลำดับทั้งหมด</p>}
        {dose && <div className="gg-focus-dose"><ListChecks size={22} aria-hidden="true" /><strong>{dose}</strong><span>{isTimed ? 'ระยะเวลา' : 'เซต × จำนวนครั้ง / เวลา'}</span></div>}
        <div className="gg-focus-anatomy">
          <img src={groupImages[selected.cat.id]} alt={`ภาพประกอบกลุ่ม ${selected.cat.label}`} loading="lazy" decoding="async" />
          <div><strong>{selected.cat.label}</strong><p>{selected.cat.group === 'muscle' ? 'ภาพประกอบกล้ามเนื้อทั่วไป ไม่ใช่แผนผังกายวิภาคที่ได้รับการรับรอง' : 'ภาพประกอบกิจกรรมทั่วไป'}</p></div>
        </div>
        <details className="gg-focus-accordion" key={`${selectedKey}-tips`}><summary>จุดสำคัญ <ChevronDown size={17} /></summary><ul>{selected.sec.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul></details>
        <details className="gg-focus-accordion" key={`${selectedKey}-exercises`}><summary>ท่าแนะนำในกลุ่ม <ChevronDown size={17} /></summary><div className="gg-focus-exercises">{selected.sec.exercises.map((ex) => <button type="button" key={ex} aria-pressed={activeEx === ex} onClick={() => setExerciseName(ex)}>{ex}</button>)}</div></details>
      </section>
    )
  }

  return (
    <section className={`gym-guide-section${isFull ? ' gg-focus-full' : ''}`} aria-label="Gym Guide">
      <div className="gym-guide-header">
        <div>
          <span className="gym-guide-kicker">
            <HeartPulse size={14} /> GYM GUIDE
          </span>
          <h2 className="gym-guide-title">Gym Guide</h2>
        </div>
      </div>

      {!isFull && (<label className="gym-guide-search" aria-label="ค้นหากล้ามเนื้อ ท่าฝึก หรือคลาส">
        <Search size={16} />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ค้นหากล้ามเนื้อ ท่าฝึก หรือคลาส..."
        />
        {query && (
          <button type="button" className="gym-guide-clear" onClick={() => setQuery('')} aria-label="ล้างคำค้นหา">
            <X size={14} />
          </button>
        )}
      </label>)}

      {!isFull && (
      <div className="gg-carousel">
        <div className="gg-carousel-head">
          <h3>กลุ่มกล้ามเนื้อ</h3>
          <div className="gg-arrows">
            <button type="button" onClick={() => scrollTrack(-1)} aria-label="กลุ่มก่อนหน้า">
              <ChevronLeft size={16} />
            </button>
            <button type="button" onClick={() => scrollTrack(1)} aria-label="กลุ่มถัดไป">
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
        <div className="gg-track" ref={trackRef} onScroll={onTrackScroll} role="list">
          {homeCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="listitem"
              className={`gg-tile${selected?.cat.id === cat.id ? ' is-active' : ''}`}
              aria-pressed={selected?.cat.id === cat.id}
              onClick={() => (onOpenCategory ? onOpenCategory(cat.id) : selectSection(cat.id, cat.sections[0].id))}
            >
              <img src={groupImages[cat.id]} alt="" width={627} height={627} loading="lazy" decoding="async" />
              <span>{cat.label}</span>
            </button>
          ))}
        </div>
        {homeCategories.length === 0 && <p className="gg-empty">ไม่พบกลุ่มที่ตรงกับคำค้น</p>}
        <div className="gg-dots" aria-hidden="true">
          {homeCategories.map((cat, i) => (
            <span key={cat.id} className={i === activeTile ? 'is-active' : ''} />
          ))}
        </div>
      </div>
      )}

      {isFull && (
        <div className={`gg-focus-layout${selected ? ' has-selection' : ''}`}>
          <aside className="gg-focus-sidebar" aria-label="เลือกกลุ่มและท่าฝึก">
            {renderPicker()}
          </aside>
          <div className="gg-focus-main">
            {selected ? renderDetail() : (
              <div className="gg-focus-empty">
                <Dumbbell size={36} aria-hidden="true" />
                <h3>เลือกกลุ่มกล้ามเนื้อ</h3>
                <p>เลือกกลุ่มเพื่อดูท่าฝึกและภาพประกอบ</p>
              </div>
            )}
          </div>
        </div>
      )}

      {isFull && (
        <dialog className="gg-focus-dialog" ref={pickerRef} aria-labelledby="gg-picker-title" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
          <div className="gg-dialog-body">
            <div className="gg-dialog-handle" aria-hidden="true" />
            <div className="gg-dialog-header">
              <h3 id="gg-picker-title">เลือกท่าฝึก</h3>
              <button type="button" className="gg-focus-icon" aria-label="ปิดแผงเลือกท่า" onClick={() => pickerRef.current?.close()}><X size={19} /></button>
            </div>
            {renderPicker()}
          </div>
        </dialog>
      )}

      <dialog className="gg-focus-preview" ref={previewRef} aria-label="ภาพท่าฝึกขนาดใหญ่" onClose={() => setPreview(null)} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
        {preview && (
          <div className="gg-preview-body">
            <div className="gg-dialog-header"><h3>{preview.alt}</h3><button type="button" className="gg-focus-icon" aria-label="ปิดภาพ" onClick={() => previewRef.current?.close()}><X size={22} /></button></div>
            <img src={preview.src} alt={preview.alt} />
            <p>ภาพประกอบเบื้องต้น ยังไม่ผ่านการตรวจจากเทรนเนอร์</p>
          </div>
        )}
      </dialog>
      {!isFull && selected && renderDetail()}
    </section>
  )
}
