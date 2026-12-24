import { useEffect, useEffectEvent, useLayoutEffect } from 'react'

export const cleanupOf = (r: unknown) => (typeof r === 'function' ? () => void r() : undefined)

export function useOnMount(f: () => unknown) {
  const exec = useEffectEvent(f)
  useEffect(() => cleanupOf(exec()), [])
}

export function useOnUnmount(f: () => void) {
  const exec = useEffectEvent(f)
  useEffect(() => () => exec(), [])
}

export function useSync(f: () => unknown, keys: readonly unknown[]) {
  const exec = useEffectEvent(f)
  useEffect(() => cleanupOf(exec()), [...keys])
}

export function useSyncBeforePaint(f: () => unknown, keys: readonly unknown[]) {
  const exec = useEffectEvent(f)
  useLayoutEffect(() => cleanupOf(exec()), [...keys])
}
