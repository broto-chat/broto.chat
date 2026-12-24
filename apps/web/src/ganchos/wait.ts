import { useCallback, useRef } from 'react'
import { useOnUnmount, useSync } from './internal'

export function useWait(stopped: boolean) {
  const id = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const target = useCallback(() => {
    clearTimeout(id.current)
    id.current = undefined
  }, [])
  const schedule = useCallback(
    (f: () => void, ms: number) => {
      target()
      id.current = setTimeout(() => {
        id.current = undefined
        f()
      }, ms)
    },
    [target],
  )
  const running = useCallback(() => id.current !== undefined, [])
  useOnUnmount(target)
  useSync(() => {
    if (stopped) target()
  }, [stopped])
  return { agenda: schedule, para: target, andando: running }
}
