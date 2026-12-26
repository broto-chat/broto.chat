import type { Id } from '@broto/types'
import { useAppState } from '../client/store'
import { manage } from './team'

export function useUndoableAgent() {
  const panel = useAppState((e) => e.painel)
  const me = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  return (agentId: Id) => {
    const agent = panel?.agentes.find((a) => a.id === agentId)
    return !!panel && !!agent && manage(panel, me, agent)
  }
}
