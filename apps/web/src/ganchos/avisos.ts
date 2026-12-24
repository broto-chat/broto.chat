import type { Notice } from '@broto/types'
import { useEffect, useEffectEvent } from 'react'
import { listenNotices } from '../cliente/store'

export function useAvisos(f: (a: Notice) => void, ligado = true) {
  const trata = useEffectEvent(f)
  useEffect(() => {
    if (!ligado) return
    return listenNotices((a) => trata(a))
  }, [ligado])
}
