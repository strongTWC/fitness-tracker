import { useCallback, useEffect, useRef, useState } from 'react'

export const POLL_INTERVAL_MS = 45000

// โหลดข้อมูลจาก API แบบมีสถานะ: idle | loading | ready | error
// - loader คืน { data, error } (ดู fitcheckApi.js)
// - เปลี่ยน enabled หรือ resetKey = ล้างข้อมูลเดิมแล้วโหลดใหม่ (เช่น ออกจากระบบ หรือเปลี่ยนกลุ่ม)
// - reload({ silent: true }) ไม่ขึ้นสถานะ loading และถ้าพลาดจะคงข้อมูลเดิมไว้ (ใช้กับ polling)
// - คำตอบที่มาช้ากว่าคำขอใหม่กว่าจะถูกทิ้ง และไม่ยิงซ้อนขณะคำขอก่อนหน้ายังไม่จบ
export function useRemote(loader, enabled, resetKey = '') {
  const [state, setState] = useState({ status: enabled ? 'loading' : 'idle', data: null, error: null })
  const loaderRef = useRef(loader)
  const sequence = useRef(0)
  const inFlight = useRef(false)
  loaderRef.current = loader

  const reload = useCallback(async ({ silent = false } = {}) => {
    if (!enabled) return
    if (silent && inFlight.current) return
    const id = ++sequence.current
    inFlight.current = true
    if (!silent) setState((current) => ({ ...current, status: 'loading', error: null }))
    const { data, error } = await loaderRef.current()
    if (id !== sequence.current) return
    inFlight.current = false
    if (error) {
      setState((current) => ({
        status: silent && current.data !== null ? 'ready' : 'error',
        data: silent ? current.data : null,
        error,
      }))
      return
    }
    setState({ status: 'ready', data, error: null })
  }, [enabled])

  useEffect(() => {
    sequence.current += 1 // ทิ้งคำตอบของคำขอที่ค้างอยู่
    inFlight.current = false
    if (!enabled) {
      setState({ status: 'idle', data: null, error: null })
      return undefined
    }
    setState({ status: 'loading', data: null, error: null })
    reload()
    return () => { sequence.current += 1 }
  }, [enabled, resetKey, reload])

  return { ...state, reload }
}

// เรียก callback ทุก intervalMs ขณะแท็บมองเห็นอยู่เท่านั้น
// แท็บถูกซ่อน = หยุด timer, กลับมามองเห็น = เรียกทันทีหนึ่งครั้งแล้วเริ่มนับใหม่
export function usePolling(callback, intervalMs, enabled) {
  const callbackRef = useRef(callback)
  callbackRef.current = callback

  useEffect(() => {
    if (!enabled) return undefined
    let timer = null
    const tick = () => callbackRef.current()
    const start = () => { if (timer === null) timer = setInterval(tick, intervalMs) }
    const stop = () => { if (timer !== null) { clearInterval(timer); timer = null } }
    const onVisibility = () => {
      if (document.hidden) {
        stop()
      } else {
        tick()
        start()
      }
    }
    if (!document.hidden) start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [enabled, intervalMs])
}
