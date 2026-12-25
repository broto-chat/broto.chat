import { useState } from 'react'
import { api, type RollbackSummary as Resumo } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { useLoad } from '../../hooks/load'
import { useInterval } from '../../hooks/teamPackage'
import { summaryCache } from './cacheSummary'
import { destinationOf, device, RollbackSummaryView } from './RollbackSummaryView'

const PULSE = 5 * 60_000

const cache = summaryCache()

export function ResumoDeVolta() {
  const ws = useAppState((e) => e.ws) as string
  const inbox = useAppState((e) => e.caixa)
  const [summary, setSummary] = useState<Resumo | null>(null)

  const ofThis = () => {
    try {
      return device()
    } catch {
      return null
    }
  }
  useLoad(
    (alive) => {
      const id = ofThis()
      if (!id) return
      cache
        .pega(
          ws,
          () => api.resumo(ws, id),
          () => api.resumoVisita(ws, id).catch(() => {}),
        )
        .then((r) => alive() && setSummary(r))
    },
    [ws],
  )
  useInterval(() => {
    const id = ofThis()
    if (id && document.visibilityState === 'visible') api.resumoVisita(ws, id).catch(() => {})
  }, PULSE)

  if (!summary) return null
  const close = () => {
    setSummary(null)
    cache.dispensa(ws)
    try {
      api.resumoDispensa(ws, device()).catch(() => {})
    } catch {}
  }
  const doOpen = async (key: string) => {
    const items = inbox?.itens ?? (await api.caixa(ws).catch(() => null))?.itens
    go(destinationOf(ws, items?.find((x) => x.chave === key)?.alvo))
  }
  return (
    <RollbackSummaryView
      resumo={summary}
      aoAbrir={(i) => void doOpen(i.chave)}
      aoVerCaixa={() => go(`/w/${ws}`)}
      aoDispensar={close}
    />
  )
}
