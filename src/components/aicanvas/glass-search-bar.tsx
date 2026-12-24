'use client'

// npm install framer-motion

import { useState, useRef, useEffect, useCallback, createContext, useContext } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { Search, X, Music, File, Bolt } from 'lucide-react'


interface Suggestion {
  icon: typeof Music
  label: string
  color: string
}


const BACKGROUND =
  'https://ik.imagekit.io/aitoolkit/bg%20images/Ethereal%20pink%20Flower%20%20(1).png'

// 6-digit hex only: two-digit alpha suffixes are appended to these colors.
const SUGGESTIONS: Suggestion[] = [
  { icon: Music, label: 'Audio visualizers',   color: '#FF5C8A' },
  { icon: File,      label: 'Documentation files', color: '#3A86FF' },
  { icon: Bolt, label: 'Quick actions',       color: '#06D6A0' },
]

export const GlassSearchContext = createContext<{ query: string; onChange: (value: string) => void; suggestions: string[] } | null>(null)

const BAR_HEIGHT = 48
const MIN_TOUCH_TARGET = 44


const glassBlur = {
  backdropFilter: 'blur(24px) saturate(1.8)',
  WebkitBackdropFilter: 'blur(24px) saturate(1.8)',
} as const

const glassPanel = {
  background: 'rgba(255, 255, 255, 0.08)',
  border: '1px solid rgba(255, 255, 255, 0.1)',
  boxShadow:
    '0 8px 40px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 0 0 0 rgba(255, 255, 255, 0), 0 0 0 rgba(255, 255, 255, 0)',
} as const

const ACTIVE_GLOW =
  '0 8px 40px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 0 0 1.5px rgba(255, 255, 255, 0.4), 0 0 20px rgba(255, 255, 255, 0.08)'


function SuggestionRow({
  suggestion,
  index,
  reducedMotion,
  onSelect,
  onClear,
  embedded = false,
}: {
  suggestion: Suggestion
  index: number
  reducedMotion: boolean
  onSelect: (label: string) => void
  onClear: (label: string) => void
  embedded?: boolean
}) {
  const [hovered, setHovered] = useState(false)
  const Icon = suggestion.icon

  return (
    <motion.div
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={
        reducedMotion
          ? { duration: 0.15 }
          : { duration: 0.15, delay: 0.06 + index * 0.04 }
      }
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 font-sans fit-glass-suggestion"
      style={{
        minHeight: MIN_TOUCH_TARGET,
        background: 'transparent',
      }}
    >
      <motion.button
        type="button"
        onClick={() => onSelect(suggestion.label)}
        animate={
          reducedMotion
            ? {}
            : {
                x: hovered ? 3 : 0,
                scale: hovered ? 1.08 : 1,
              }
        }
        whileTap={reducedMotion ? undefined : { scale: 0.90 }}
        transition={{ type: 'spring', stiffness: 320, damping: 20 }}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 fit-glass-suggestion-button"
        style={{ background: 'transparent', transformOrigin: 'left center' }}
      >
        <div
          className="flex shrink-0 items-center justify-center rounded-xl"
          style={{
            width: 32,
            height: 32,
            background: `${suggestion.color}18`,
            border: `1px solid ${suggestion.color}22`,
          }}
        >
          <Icon size={16} style={{ color: suggestion.color }} />
        </div>

        <span
          className="text-sm font-semibold font-sans"
          style={{
            color: hovered ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.75)',
            transition: 'color 0.15s',
          }}
        >
          {suggestion.label}
        </span>
      </motion.button>

      {!embedded && <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onClear(suggestion.label) }}
        className="shrink-0 cursor-pointer rounded-full px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wide text-white/40 font-sans"
        style={{ background: 'rgba(255, 255, 255, 0.06)' }}
        aria-label={`Clear ${suggestion.label}`}
      >
        Clear
      </button>}
    </motion.div>
  )
}


export default function GlassSearchBar() {
  const [isActive, setIsActive] = useState(false)
  const controlled = useContext(GlassSearchContext)
  const [localQuery, setLocalQuery] = useState('')
  const query = controlled?.query ?? localQuery
  const setQuery = controlled?.onChange ?? setLocalQuery
  const [hiddenSuggestions, setHiddenSuggestions] = useState<Set<string>>(new Set())

  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const prefersReduced = useReducedMotion()
  const reducedMotion = prefersReduced ?? false

  const suggestions: Suggestion[] = controlled ? controlled.suggestions.map(label => ({ icon: Search, label, color: "#38B96F" })) : SUGGESTIONS
  const filteredSuggestions = suggestions
    .filter((s) => !hiddenSuggestions.has(s.label))
    .filter((s) =>
      query.trim() ? s.label.toLowerCase().includes(query.trim().toLowerCase()) : true
    ).slice(0, controlled ? 5 : undefined)


  const activate = useCallback(() => {
    setIsActive(true)
    requestAnimationFrame(() => {
      inputRef.current?.focus()
    })
  }, [])


  const deactivate = useCallback(() => {
    setIsActive(false)
    if (!controlled) setQuery('')
    inputRef.current?.blur()
  }, [controlled, setQuery])


  useEffect(() => {
    if (!isActive) return

    function handleClickOutside(e: MouseEvent | TouchEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        deactivate()
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('touchstart', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('touchstart', handleClickOutside)
    }
  }, [isActive, deactivate])


  useEffect(() => {
    if (!isActive) return

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault() // Keep the real Guide filter when dismissing suggestions.
        deactivate()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isActive, deactivate])


  function handleClear() {
    setQuery('')
    inputRef.current?.focus()
  }

  function handleSuggestionSelect(label: string) {
    setQuery(label)
    if (controlled) { setIsActive(false); inputRef.current?.blur() }
    else inputRef.current?.focus()
  }

  function handleSuggestionClear(label: string) {
    setHiddenSuggestions((prev) => new Set(prev).add(label))
  }

  const springOrFade = reducedMotion
    ? { duration: 0.15 }
    : ({ type: 'spring', stiffness: 400, damping: 30 } as const)

  return (
    <div className={controlled ? "fit-glass-search" : "relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#1A1A19]"}>
      {!controlled && <img
        src={BACKGROUND}
        alt=""
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-60"
      />}

      <div
        ref={containerRef}
        className={controlled ? "fit-glass-search-container" : "absolute w-[calc(100%-2rem)] max-w-[380px]"}
        style={controlled ? undefined : { top: '30%', left: '50%', transform: 'translateX(-50%)' }}
      >
        <motion.div
          animate={{
            boxShadow: controlled ? "none" : isActive ? ACTIVE_GLOW : glassPanel.boxShadow,
          }}
          transition={springOrFade}
          onClick={!isActive ? activate : undefined}
          className="relative isolate flex w-full cursor-text items-center rounded-3xl fit-glass-search-bar"
          style={{
            height: BAR_HEIGHT,
            ...glassPanel,
            borderRadius: 24,
          }}
        >
          <div
            className="pointer-events-none absolute inset-0 z-[-1]"
            style={{ ...glassBlur, borderRadius: 24 }}
          />

          <div
            className="flex shrink-0 items-center justify-center"
            style={{
              width: BAR_HEIGHT,
              height: BAR_HEIGHT,
              minWidth: MIN_TOUCH_TARGET,
              minHeight: MIN_TOUCH_TARGET,
            }}
          >
            <Search
              size={20}
              className="text-white/50"
            />
          </div>

          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={activate}
            onKeyDown={e => { if (controlled && (e.key === 'Escape' || e.key === 'Enter')) { e.preventDefault(); e.stopPropagation(); deactivate() } }}
            placeholder={controlled ? "ค้นหากล้ามเนื้อ ท่าฝึก หรือคลาส..." : "Search components..."}
            className="min-w-0 flex-1 bg-transparent font-sans text-sm font-medium text-white/90 placeholder-white/30 outline-none"
            style={{ caretColor: '#7D8D41' }}
            type="search"
            aria-label={controlled ? "ค้นหากล้ามเนื้อ ท่าฝึก หรือคลาส" : "Search components"}
          />

          <AnimatePresence>
            {query.length > 0 && (
              <motion.button
                type="button"
                key="clear"
                initial={
                  reducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.5 }
                }
                animate={
                  reducedMotion
                    ? { opacity: 1 }
                    : { opacity: 1, scale: 1 }
                }
                exit={
                  reducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.5 }
                }
                transition={springOrFade}
                onClick={handleClear}
                className="flex shrink-0 cursor-pointer items-center justify-center rounded-full"
                style={{
                  width: controlled ? 44 : 20,
                  height: controlled ? 44 : 20,
                  marginRight: 14,
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                }}
                whileHover={{ backgroundColor: 'rgba(255, 255, 255, 0.14)' }}
                whileTap={reducedMotion ? undefined : { scale: 0.88 }}
                aria-label={controlled ? "ล้างคำค้นหา" : "Clear search"}
              >
                <X size={controlled ? 16 : 10} className="text-white/60" />
              </motion.button>
            )}
          </AnimatePresence>
        </motion.div>

        <AnimatePresence>
          {isActive && filteredSuggestions.length > 0 && (
            <motion.div
              key="dropdown"
              initial={
                reducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, scale: 0.95, y: -8, filter: 'blur(4px)' }
              }
              animate={
                reducedMotion
                  ? { opacity: 1 }
                  : { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }
              }
              exit={
                reducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, scale: 0.95, y: -8, filter: 'blur(4px)' }
              }
              transition={
                reducedMotion
                  ? { duration: 0.15 }
                  : { type: 'spring', stiffness: 350, damping: 28 }
              }
              className="absolute left-0 right-0 rounded-2xl p-2 fit-glass-search-dropdown"
              style={{ ...glassPanel, ...glassBlur, transformOrigin: 'top center', top: BAR_HEIGHT + 8 }}
            >

              <div
                className="absolute left-6 right-6 top-0 h-[1px]"
                style={{
                  background:
                    'linear-gradient(90deg, transparent, rgba(255,255,255,0.18), transparent)',
                }}
              />

              <p className="mb-0.5 px-3 pt-1 text-[10px] font-semibold uppercase tracking-widest text-white/25 font-sans">
                {controlled ? (query.trim() ? 'คำค้นที่ตรงกัน' : 'คำค้นแนะนำ') : query.trim() ? 'Results' : 'Suggestions'}
              </p>

              {filteredSuggestions.map((suggestion, i) => (
                <SuggestionRow
                  key={suggestion.label}
                  suggestion={suggestion}
                  index={i}
                  reducedMotion={reducedMotion}
                  onSelect={handleSuggestionSelect}
                  onClear={handleSuggestionClear}
                  embedded={!!controlled}
                />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
