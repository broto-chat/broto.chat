import { useSyncExternalStore } from 'react'

let open = 0
const listeners = new Set<() => void>()

export function microphoneMark(): () => void {
  open++
  for (const f of listeners) f()
  let loose = false
  return () => {
    if (loose) return
    loose = true
    open--
    for (const f of listeners) f()
  }
}

export const usageMicrophoneOpenMicrophone = () => open > 0

export function useOpenMicrophone() {
  return useSyncExternalStore((f) => {
    listeners.add(f)
    return () => listeners.delete(f)
  }, usageMicrophoneOpenMicrophone)
}
