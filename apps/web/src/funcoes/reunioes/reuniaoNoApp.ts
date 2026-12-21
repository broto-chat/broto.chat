import { useRef, useState } from 'react'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { useAvisos } from '../../ganchos/avisos'
import { useAcoesNaJanela, useMandaParaOApp } from '../../ganchos/ponte'
import { useDepois } from '../../ganchos/tempo'
import { avisa } from '../../primitivas/Avisos'
import { microfoneAberto, useMicrofoneAberto } from '../../primitivas/microfoneEmUso'
import {
  comecaReuniao,
  type GravacaoReuniao,
  terminaReuniao,
  tituloDeAgora,
  useGravacaoReuniao,
} from './gravaReuniao'

type PonteReuniao = { estado: (e: unknown) => void }
const ponte = (): PonteReuniao | undefined =>
  (window as { brotoApp?: { reuniao?: PonteReuniao } }).brotoApp?.reuniao

interface AcoesDoNotch {
  gravar: (o?: { eventoId?: string; titulo?: string }) => Promise<void>
  terminar: () => Promise<void>
  abrir: () => void
}
declare global {
  interface Window {
    __brotoReuniao?: AcoesDoNotch
  }
}

export function useReuniaoNoApp() {
  const ws = useEstado((e) => e.ws)
  const g = useGravacaoReuniao()
  const mic = useMicrofoneAberto()
  const [escrevendo, setEscrevendo] = useState<{ id: string; titulo: string; decorrido: number } | null>(null)
  const antes = useRef<GravacaoReuniao | null>(g)
  antes.current = g

  const [anterior, setAnterior] = useState(g)
  if (anterior !== g) {
    setAnterior(g)
    if (anterior && !g)
      setEscrevendo({ id: anterior.reuniaoId, titulo: anterior.titulo, decorrido: anterior.decorrido })
  }

  useAvisos((a) => {
    if (!escrevendo || a.tipo !== 'reuniao' || a.reuniao.id !== escrevendo.id) return
    if (a.reuniao.estado !== 'pronta' && a.reuniao.estado !== 'falhou') return
    ponte()?.estado({
      reuniao: null,
      microfone: microfoneAberto(),
      ...(a.reuniao.estado === 'pronta' ? { pronta: a.reuniao.titulo } : {}),
    })
    setEscrevendo(null)
  }, escrevendo !== null)
  useDepois(() => setEscrevendo(null), escrevendo ? 3 * 60_000 : null, [escrevendo])

  const reuniao = g
    ? {
        estado: g.terminando ? 'terminando' : 'gravando',
        titulo: g.titulo,
        decorrido: Math.min(86_400, Math.floor(g.decorrido / 1000)),
        nivel: Math.round(Math.max(g.niveis.eu, g.niveis.outros) * 10),
        chamada: g.fontes.outros === 'ouvindo',
        falas: g.falas,
      }
    : escrevendo
      ? {
          estado: 'escrevendo',
          titulo: escrevendo.titulo,
          decorrido: Math.min(86_400, Math.floor(escrevendo.decorrido / 1000)),
          nivel: 0,
          chamada: false,
          falas: [],
        }
      : null
  useMandaParaOApp({ reuniao, microfone: mic }, (v) => ponte()?.estado(v))

  useAcoesNaJanela(
    '__brotoReuniao',
    ponte() && ws
      ? {
          gravar: async (o?: { eventoId?: string; titulo?: string }) => {
            try {
              const r = await comecaReuniao(ws, o?.titulo || tituloDeAgora(), o?.eventoId)
              vai(`/w/${ws}/reunioes/${r.id}`)
            } catch (e) {
              avisa((e as Error).message, { erro: true })
            }
          },
          terminar: () => terminaReuniao(),
          abrir: () => {
            const id = antes.current?.reuniaoId ?? escrevendo?.id
            vai(id ? `/w/${ws}/reunioes/${id}` : `/w/${ws}/reunioes`)
          },
        }
      : null,
  )
}
