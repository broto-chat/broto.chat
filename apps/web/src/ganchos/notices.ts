import type { Notice } from '@broto/types'
import { useEffect, useEffectEvent } from 'react'
import { listenNotices } from '../cliente/store'

export function useNotices(f: (a: Notice) => void, enabled = true) {
  const handle = useEffectEvent(f)
  useEffect(() => {
    if (!enabled) return
    return listenNotices((a) => handle(a))
  }, [enabled])
}
