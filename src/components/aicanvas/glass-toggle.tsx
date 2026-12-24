'use client'

// npm install framer-motion

import { createContext, useContext, useState, useEffect, useId } from 'react'
import { motion, MotionConfig, useReducedMotion, useSpring, useTransform } from 'framer-motion'

// AI Canvas Glass Toggle (MIT), adapted for the existing FitCheck theme state.
// The default no-provider GlassToggle retains its original standalone demo.
export const GlassToggleContext = createContext<{ checked: boolean; onChange: (checked: boolean) => void } | null>(null)

function Toggle({
  label,
  defaultOn = false,
  color,
  delay,
  checked,
  onChange,
  statusLabels = ['Off', 'On'],
}: {
  label: string
  defaultOn?: boolean
  // 6-digit hex only: two-digit alpha suffixes are appended to it.
  color: string
  delay: number
  checked?: boolean
  onChange?: (checked: boolean) => void
  statusLabels?: readonly [string, string]
}) {
  const [localOn, setLocalOn] = useState(defaultOn)
  const on = checked ?? localOn
  const labelId = useId()
  const reduceMotion = useReducedMotion()
  const progress = useSpring(defaultOn ? 1 : 0, { stiffness: 300, damping: 22 })

  useEffect(() => {
    if (reduceMotion) progress.jump(on ? 1 : 0)
    else progress.set(on ? 1 : 0)
  }, [on, progress, reduceMotion])

  const trackBg = useTransform(
    progress,
    [0, 1],
    ['rgba(255,255,255,0.08)', `${color}44`]
  )
  const trackBorder = useTransform(
    progress,
    [0, 1],
    ['rgba(255,255,255,0.1)', `${color}55`]
  )
  const thumbX = useTransform(progress, [0, 1], [3, 27])
  const thumbShadow = useTransform(
    progress,
    [0, 1],
    ['0 2px 8px rgba(0,0,0,0.3)', `0 2px 16px ${color}44`]
  )

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, x: -16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ type: 'spring', stiffness: 200, damping: 22, delay }}
      className="flex items-center justify-between"
    >
      <div className="flex flex-col">
        <span id={labelId} className="text-sm font-medium text-white/60">{label}</span>
        <motion.span
          animate={{ opacity: on ? 1 : 0.5 }}
          className="text-[11px]"
          style={{ color: on ? color : 'rgba(255,255,255,0.25)' }}
        >
          {statusLabels[on ? 1 : 0]}
        </motion.span>
      </div>

      <motion.button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={labelId}
        onClick={() => onChange ? onChange(!on) : setLocalOn(!on)}
        className="relative h-8 w-14 cursor-pointer rounded-full p-0"
        style={{
          background: trackBg,
          border: '1px solid',
          borderColor: trackBorder,
          boxShadow: on ? `0 0 20px ${color}15, inset 0 1px 2px rgba(0,0,0,0.1)` : 'inset 0 1px 2px rgba(0,0,0,0.2)',
        }}
        whileTap={reduceMotion ? undefined : { scale: 0.95 }}
      >
        <motion.div
          className="absolute inset-0 rounded-full"
          animate={{ opacity: on ? 0.3 : 0 }}
          style={{ background: `radial-gradient(circle at 75% 50%, ${color}, transparent 70%)` }}
        />

        <motion.div
          className="absolute top-1/2 h-6 w-6 rounded-full"
          style={{
            x: thumbX,
            y: '-50%',
            background: on
              ? `linear-gradient(135deg, rgba(255,255,255,0.95), rgba(255,255,255,0.85))`
              : 'linear-gradient(135deg, rgba(255,255,255,0.7), rgba(255,255,255,0.5))',
            boxShadow: thumbShadow,
          }}
        >
          <div
            className="absolute inset-[2px] rounded-full"
            style={{
              background: 'linear-gradient(180deg, rgba(255,255,255,0.5) 0%, transparent 60%)',
            }}
          />
        </motion.div>
      </motion.button>
    </motion.div>
  )
}

export default function GlassToggle() {
  const setting = useContext(GlassToggleContext)
  if (setting) {
    return (
      <MotionConfig reducedMotion="user">
        <Toggle label="โหมดมืด" defaultOn={setting.checked} checked={setting.checked} onChange={setting.onChange} color="#38B96F" delay={0} statusLabels={['ปิด', 'เปิด']} />
      </MotionConfig>
    )
  }
  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#1A1A19]">
      <img
        src="https://ik.imagekit.io/aitoolkit/bg%20images/Ethereal%20Orange%20Flower%201%20(1).png"
        alt=""
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-60"
      />
      <motion.div
        // No opacity in initial: below 1 it hides the blur until the fade ends.
        initial={{ y: 20, scale: 0.96 }}
        animate={{ y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 200, damping: 22 }}
        className="relative isolate flex w-[320px] flex-col gap-5 rounded-3xl px-7 py-7"
        style={{
          background: 'rgba(255, 255, 255, 0.06)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          boxShadow: '0 12px 40px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
        }}
      >
        {/* z-[-1] relies on the panel's isolate; without it the blur falls behind the page. */}
        <div
          className="pointer-events-none absolute inset-0 z-[-1] rounded-3xl"
          style={{ backdropFilter: 'blur(24px) saturate(1.6)', WebkitBackdropFilter: 'blur(24px) saturate(1.6)' }}
        />
        <div
          className="absolute left-7 right-7 top-0 h-[1px]"
          style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.2), transparent)' }}
        />

        <h3 className="text-base font-semibold text-white/80">Preferences</h3>

        <Toggle label="Dark Mode" defaultOn={true} color="#FF6BF5" delay={0.1} />

        <div className="h-[1px] w-full" style={{ background: 'rgba(255,255,255,0.06)' }} />

        <Toggle label="Notifications" defaultOn={true} color="#06D6A0" delay={0.15} />

        <div className="h-[1px] w-full" style={{ background: 'rgba(255,255,255,0.06)' }} />

        <Toggle label="Auto-Update" defaultOn={false} color="#FFBE0B" delay={0.2} />

        <div className="h-[1px] w-full" style={{ background: 'rgba(255,255,255,0.06)' }} />

        <Toggle label="Analytics" defaultOn={false} color="#FF7B54" delay={0.25} />

        <div className="h-[1px] w-full" style={{ background: 'rgba(255,255,255,0.06)' }} />

        <Toggle label="Haptic Feedback" defaultOn={true} color="#3A86FF" delay={0.3} />
      </motion.div>
    </div>
  )
}
