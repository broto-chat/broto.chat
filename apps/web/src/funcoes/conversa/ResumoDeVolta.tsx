import { useState } from 'react'
import { api, type RollbackSummary as Resumo } from '../../cliente/api'
import { go } from '../../cliente/route'
import { useEstado } from '../../cliente/store'
import { useCarrega } from '../../ganchos/carga'
import { useIntervalo } from '../../ganchos/tempo'
import { destinoDe, dispositivo, ResumoDeVoltaVista } from './ResumoDeVoltaVista'
import { cacheDeResumo } from './resumoCache'

const PULSO = 5 * 60_000

const cache = cacheDeResumo()

export function ResumoDeVolta() {
  const ws = useEstado((e) => e.ws) as string
  const caixa = useEstado((e) => e.caixa)
  const [resumo, setResumo] = useState<Resumo | null>(null)

  const deste = () => {
    try {
      return dispositivo()
    } catch {
      return null
    }
  }
  useCarrega(
    (vivo) => {
      const id = deste()
      if (!id) return
      cache
        .pega(
          ws,
          () => api.resumo(ws, id),
          () => api.resumoVisita(ws, id).catch(() => {}),
        )
        .then((r) => vivo() && setResumo(r))
    },
    [ws],
  )
  useIntervalo(() => {
    const id = deste()
    if (id && document.visibilityState === 'visible') api.resumoVisita(ws, id).catch(() => {})
  }, PULSO)

  if (!resumo) return null
  const fecha = () => {
    setResumo(null)
    cache.dispensa(ws)
    try {
      api.resumoDispensa(ws, dispositivo()).catch(() => {})
    } catch {}
  }
  const abre = async (chave: string) => {
    const itens = caixa?.itens ?? (await api.caixa(ws).catch(() => null))?.itens
    go(destinoDe(ws, itens?.find((x) => x.chave === chave)?.alvo))
  }
  return (
    <ResumoDeVoltaVista
      resumo={resumo}
      aoAbrir={(i) => void abre(i.chave)}
      aoVerCaixa={() => go(`/w/${ws}`)}
      aoDispensar={fecha}
    />
  )
}
