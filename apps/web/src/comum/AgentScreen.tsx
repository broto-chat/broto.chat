import type { Agent, Machine } from '@broto/types'
import { useState } from 'react'
import { useEstado } from '../cliente/store'
import { agentMachine } from './machines'
import { approve } from './team'
import { VisorTela } from './VisorTela'

export function useMachineWithScreen(agent: Agent | null | undefined): Machine | undefined {
  const panel = useEstado((e) => e.painel)
  if (!panel || !agent) return undefined
  const machine = panel.maquinas.find((m) => m.id === agentMachine(agent, panel.workspace))
  return machine?.estado === 'connected' && machine.sistema?.tela ? machine : undefined
}

export function AgentScreen({ agent, close }: { agent: Agent; close: () => void }) {
  const panel = useEstado((e) => e.painel)
  const me = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const machine = useMachineWithScreen(agent)
  const [takeOver, setTakeOver] = useState(false)
  if (!panel || !machine) return null
  return (
    <VisorTela
      agente={agent}
      maquina={machine}
      assumir={takeOver}
      possoAssumir={panel.permissoes.includes('maquinas.gerenciar') || approve(panel, me, agent)}
      alterna={setTakeOver}
      fecha={close}
    />
  )
}
