import type { AgentState, RunState, TaskState } from '@broto/types'
import { translate } from '@broto/types'
import type { Colors } from './theme'

const AGENT_ROLE: Record<AgentState, keyof Colors> = {
  idle: 'textoFraco',
  thinking: 'aoVivo',
  working: 'aoVivo',
  waiting: 'atencao',
  replied: 'pronto',
  failed: 'erro',
  sleeping: 'textoFraco',
}

const RUN_ROLE: Record<RunState, keyof Colors> = {
  queued: 'textoFraco',
  running: 'aoVivo',
  waiting: 'atencao',
  ready: 'pronto',
  failed: 'erro',
  stopped: 'textoFraco',
}

export const agentState = (e: AgentState) => ({
  texto: translate(`agent.${e}`),
  papel: AGENT_ROLE[e],
})

export const taskState = (e: TaskState) => translate(`task.${e}`)

export const runState = (e: RunState) => ({
  texto: translate(`run.${e}`),
  papel: RUN_ROLE[e],
})
