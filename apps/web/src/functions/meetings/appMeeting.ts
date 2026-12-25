import { useRef, useState } from 'react'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { useSendToApp, useWindowActions } from '../../hooks/bridge'
import { useNotices } from '../../hooks/notices'
import { useAfter } from '../../hooks/teamPackage'
import { usageMicrophoneOpenMicrophone, useOpenMicrophone } from '../../primitives/microphoneInUse'
import { noticesNotify } from '../../primitives/Notices'
import {
  finishMeeting,
  type MeetingRecording,
  nowTitle,
  startMeeting,
  useMeetingRecording,
} from './recordMeeting'

type MeetingBridge = { estado: (e: unknown) => void }
const bridge = (): MeetingBridge | undefined =>
  (window as { brotoApp?: { reuniao?: MeetingBridge } }).brotoApp?.reuniao

interface NotchActions {
  gravar: (o?: { eventoId?: string; titulo?: string }) => Promise<void>
  terminar: () => Promise<void>
  abrir: () => void
}
declare global {
  interface Window {
    __brotoReuniao?: NotchActions
  }
}

export function useAppMeeting() {
  const ws = useAppState((e) => e.ws)
  const g = useMeetingRecording()
  const mic = useOpenMicrophone()
  const [writing, setWriting] = useState<{ id: string; titulo: string; decorrido: number } | null>(null)
  const before = useRef<MeetingRecording | null>(g)
  before.current = g

  const [previous, setPrevious] = useState(g)
  if (previous !== g) {
    setPrevious(g)
    if (previous && !g)
      setWriting({ id: previous.reuniaoId, titulo: previous.titulo, decorrido: previous.decorrido })
  }

  useNotices((a) => {
    if (!writing || a.tipo !== 'reuniao' || a.reuniao.id !== writing.id) return
    if (a.reuniao.estado !== 'ready' && a.reuniao.estado !== 'failed') return
    bridge()?.estado({
      reuniao: null,
      microfone: usageMicrophoneOpenMicrophone(),
      ...(a.reuniao.estado === 'ready' ? { pronta: a.reuniao.titulo } : {}),
    })
    setWriting(null)
  }, writing !== null)
  useAfter(() => setWriting(null), writing ? 3 * 60_000 : null, [writing])

  const meeting = g
    ? {
        estado: g.terminando ? 'terminando' : 'gravando',
        titulo: g.titulo,
        decorrido: Math.min(86_400, Math.floor(g.decorrido / 1000)),
        nivel: Math.round(Math.max(g.niveis.eu, g.niveis.outros) * 10),
        chamada: g.fontes.outros === 'ouvindo',
        falas: g.falas,
      }
    : writing
      ? {
          estado: 'escrevendo',
          titulo: writing.titulo,
          decorrido: Math.min(86_400, Math.floor(writing.decorrido / 1000)),
          nivel: 0,
          chamada: false,
          falas: [],
        }
      : null
  useSendToApp({ reuniao: meeting, microfone: mic }, (v) => bridge()?.estado(v))

  useWindowActions(
    '__brotoReuniao',
    bridge() && ws
      ? {
          gravar: async (o?: { eventoId?: string; titulo?: string }) => {
            try {
              const r = await startMeeting(ws, o?.titulo || nowTitle(), o?.eventoId)
              go(`/w/${ws}/reunioes/${r.id}`)
            } catch (e) {
              noticesNotify((e as Error).message, { erro: true })
            }
          },
          terminar: () => finishMeeting(),
          abrir: () => {
            const id = before.current?.reuniaoId ?? writing?.id
            go(id ? `/w/${ws}/reunioes/${id}` : `/w/${ws}/reunioes`)
          },
        }
      : null,
  )
}
