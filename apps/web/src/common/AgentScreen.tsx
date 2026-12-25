import type { Agent, Machine } from '@broto/types'
import { useState } from 'react'
import { useAppState } from '../client/store'
import { agentMachine } from './machines'
import { ScreenViewer } from './ScreenViewer'
import { approve } from './team'

export function useMachineWithScreen(agent: Agent | null | undefined): Machine | undefined {
  const panel = useAppState((e) => e.painel)
  if (!panel || !agent) return undefined
  const machine = panel.maquinas.find((m) => m.id === agentMachine(agent, panel.workspace))
  return machine?.estado === 'connected' && machine.sistema?.tela ? machine : undefined
}

export function AgentScreen({
  agent,
  close,
  assumido = false,
}: {
  agent: Agent
  close: () => void
  assumido?: boolean
}) {
  const panel = useAppState((e) => e.painel)
  const me = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const machine = useMachineWithScreen(agent)
  const [takeOver, setTakeOver] = useState(assumido)
  if (!panel || !machine) return null
  return (
    <ScreenViewer
      agente={agent}
      maquina={machine}
      assumir={takeOver}
      possoAssumir={panel.permissoes.includes('maquinas.gerenciar') || approve(panel, me, agent)}
      alterna={setTakeOver}
      fecha={close}
    />
  )
}
