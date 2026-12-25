import { useEffectEvent } from 'react'
import { useSincroniza } from './internal'

export function comecaIntervalo(f: () => void, ms: number | null, imediato = false) {
  if (ms === null) return () => {}
  if (imediato) f()
  const t = setInterval(f, ms)
  return () => clearInterval(t)
}

export function comecaDepois(f: () => void, ms: number | null) {
  if (ms === null) return () => {}
  const t = setTimeout(f, ms)
  return () => clearTimeout(t)
}

export function useIntervalo(
  f: () => void,
  ms: number | null,
  imediato = false,
  chaves: readonly unknown[] = [],
) {
  const tique = useEffectEvent(f)
  useSincroniza(() => comecaIntervalo(() => tique(), ms, imediato), [ms, imediato, ...chaves])
}

export function useDepois(f: () => void, ms: number | null, chaves: readonly unknown[] = []) {
  const dispara = useEffectEvent(f)
  useSincroniza(() => comecaDepois(() => dispara(), ms), [ms, ...chaves])
}
