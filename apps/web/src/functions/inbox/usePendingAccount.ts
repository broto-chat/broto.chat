import type { DemoPending } from '@broto/types'
import { useCallback, useState } from 'react'
import { api } from '../../client/api'
import { useLoad } from '../../hooks/load'

export function usePendingAccount(ws: string, ask: boolean) {
  const [pending, setPending] = useState<DemoPending | null>(null)
  const load = useCallback(
    (alive: () => boolean) => {
      if (!ask) return
      return api
        .demoStatus(ws)
        .then((r) => alive() && setPending(r.pending))
        .catch(() => {})
    },
    [ws, ask],
  )
  useLoad(load, [load], { aviso: (a) => a.tipo === 'contas_ia' })
  return ask ? pending : null
}
