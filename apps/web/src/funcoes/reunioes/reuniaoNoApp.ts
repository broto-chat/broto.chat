import { useRef, useState } from 'react'
import { go } from '../../cliente/route'
import { useEstado } from '../../cliente/store'
import { useSendToApp, useWindowActions } from '../../ganchos/bridge'
import { useNotices } from '../../ganchos/notices'
import { useAfter } from '../../ganchos/time'
import { usageMicrophoneOpenMicrophone, useOpenMicrophone } from '../../primitivas/microphoneInUse'
import { noticesNotify } from '../../primitivas/Notices'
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
  const mic = useOpenMicrophone()
  const [escrevendo, setEscrevendo] = useState<{ id: string; titulo: string; decorrido: number } | null>(null)
  const antes = useRef<GravacaoReuniao | null>(g)
  antes.current = g

  const [anterior, setAnterior] = useState(g)
  if (anterior !== g) {
    setAnterior(g)
    if (anterior && !g)
      setEscrevendo({ id: anterior.reuniaoId, titulo: anterior.titulo, decorrido: anterior.decorrido })
  }

  useNotices((a) => {
    if (!escrevendo || a.tipo !== 'reuniao' || a.reuniao.id !== escrevendo.id) return
    if (a.reuniao.estado !== 'ready' && a.reuniao.estado !== 'failed') return
    ponte()?.estado({
      reuniao: null,
      microfone: usageMicrophoneOpenMicrophone(),
      ...(a.reuniao.estado === 'ready' ? { pronta: a.reuniao.titulo } : {}),
    })
    setEscrevendo(null)
  }, escrevendo !== null)
  useAfter(() => setEscrevendo(null), escrevendo ? 3 * 60_000 : null, [escrevendo])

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
  useSendToApp({ reuniao, microfone: mic }, (v) => ponte()?.estado(v))

  useWindowActions(
    '__brotoReuniao',
    ponte() && ws
      ? {
          gravar: async (o?: { eventoId?: string; titulo?: string }) => {
            try {
              const r = await comecaReuniao(ws, o?.titulo || tituloDeAgora(), o?.eventoId)
              go(`/w/${ws}/reunioes/${r.id}`)
            } catch (e) {
              noticesNotify((e as Error).message, { erro: true })
            }
          },
          terminar: () => terminaReuniao(),
          abrir: () => {
            const id = antes.current?.reuniaoId ?? escrevendo?.id
            go(id ? `/w/${ws}/reunioes/${id}` : `/w/${ws}/reunioes`)
          },
        }
      : null,
  )
}
