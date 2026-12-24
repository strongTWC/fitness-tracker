import GlassToggle, { GlassToggleContext } from '@/components/aicanvas/glass-toggle'
import '../glass-toggle.css'

/** Adapt the original no-props demo to FitCheck's real theme state, without demo settings. */
export default function ProfileGlassToggle({ checked, onChange }: {
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <section className="fit-glass-toggle" aria-label="การแสดงผล">
      <GlassToggleContext.Provider value={{ checked, onChange }}>
        <GlassToggle />
      </GlassToggleContext.Provider>
    </section>
  )
}
