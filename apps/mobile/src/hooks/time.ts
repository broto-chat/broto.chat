import { useEffectEvent } from 'react'
import { useSync } from './internal'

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

export function useInterval(
  f: () => void,
  ms: number | null,
  immediate = false,
  keys: readonly unknown[] = [],
) {
  const tick = useEffectEvent(f)
  useSync(() => startInterval(() => tick(), ms, immediate), [ms, immediate, ...keys])
}

export function useAfter(f: () => void, ms: number | null, keys: readonly unknown[] = []) {
  const fire = useEffectEvent(f)
  useSync(() => startAfter(() => fire(), ms), [ms, ...keys])
}
