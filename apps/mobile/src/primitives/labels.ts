import type { AgentState, RunState, TaskState } from '@broto/types'
import { translate } from '@broto/types'
import type { Cores } from './theme'

const PAPEL_DO_AGENTE: Record<AgentState, keyof Cores> = {
  idle: 'textoFraco',
  thinking: 'aoVivo',
  working: 'aoVivo',
  waiting: 'atencao',
  replied: 'pronto',
  failed: 'erro',
  sleeping: 'textoFraco',
}

const PAPEL_DA_EXECUCAO: Record<RunState, keyof Cores> = {
  queued: 'textoFraco',
  running: 'aoVivo',
  waiting: 'atencao',
  ready: 'pronto',
  failed: 'erro',
  stopped: 'textoFraco',
}

export const estadoDoAgente = (e: AgentState) => ({
  texto: translate(`agent.${e}`),
  papel: PAPEL_DO_AGENTE[e],
})

export const estadoDaTarefa = (e: TaskState) => translate(`task.${e}`)

export const estadoDaExecucao = (e: RunState) => ({
  texto: translate(`run.${e}`),
  papel: PAPEL_DA_EXECUCAO[e],
})
