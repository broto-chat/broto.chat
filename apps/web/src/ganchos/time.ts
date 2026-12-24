import { useCallback, useEffect, useEffectEvent, useRef } from 'react'
import { useOnUnmount } from './internal'

export function startInterval(f: () => void, ms: number | null, immediate = false) {
  if (ms === null) return () => {}
  if (immediate) f()
  const t = setInterval(f, ms)
  return () => clearInterval(t)
}

export function startAfter(f: () => void, ms: number | null) {
  if (ms === null) return () => {}
  const t = setTimeout(f, ms)
  return () => clearTimeout(t)
}

export function startUntil(f: () => void, when: number | null, now = Date.now()) {
  return startAfter(f, when === null ? null : Math.max(0, when - now))
}

export function useInterval(f: () => void, ms: number | null, immediate = false) {
  const tick = useEffectEvent(f)
  useEffect(() => startInterval(() => tick(), ms, immediate), [ms, immediate])
}

export function useAfter(f: () => void, ms: number | null, keys: readonly unknown[] = []) {
  const fire = useEffectEvent(f)
  useEffect(() => startAfter(() => fire(), ms), [ms, ...keys])
}

export function useUntil(f: () => void, when: number | null) {
  const fire = useEffectEvent(f)
  useEffect(() => startUntil(() => fire(), when), [when])
}

export function useClock() {
  const t = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const cancel = useCallback(() => clearTimeout(t.current), [])
  const schedule = useCallback(
    (f: () => void, ms: number) => {
      cancel()
      t.current = setTimeout(f, ms)
    },
    [cancel],
  )
  useOnUnmount(cancel)
  return { agenda: schedule, cancela: cancel }
}
