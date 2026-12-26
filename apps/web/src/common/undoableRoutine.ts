import type { Id } from '@broto/types'
import { api } from '../client/api'
import { useAppState } from '../client/store'
import { useFetched } from '../hooks/fetched'
import { maintains } from './team'

export function useUndoableRoutine(wanted: boolean) {
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const me = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const routines = useFetched(() => (wanted ? api.rotinas(ws) : Promise.resolve([])), [ws, Number(wanted)], {
    aviso: (a) => wanted && a.tipo === 'rotina',
  })
  return (routineId: Id) => {
    const routine = routines.data?.find((r) => r.id === routineId)
    const agent = panel?.agentes.find((a) => a.id === routine?.agenteId)
    return !!panel && !!routine && !!agent && maintains(panel, me, routine, agent)
  }
}
