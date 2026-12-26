import { useEffect, useEffectEvent } from 'react'

export const cleanupOf = (r: unknown) => (typeof r === 'function' ? () => void r() : undefined)

export function useOnMount(f: () => unknown) {
  const exec = useEffectEvent(f)
  useEffect(() => cleanupOf(exec()), [])
}

export function useSync(f: () => unknown, keys: readonly unknown[]) {
  const exec = useEffectEvent(f)
  useEffect(() => cleanupOf(exec()), [...keys])
}
