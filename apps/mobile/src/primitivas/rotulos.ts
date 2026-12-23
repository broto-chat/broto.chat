import type { EstadoAgente, EstadoExecucao, EstadoTarefa } from '@broto/tipos'
import { traduz } from '@broto/tipos'
import type { Cores } from './tema'

const PAPEL_DO_AGENTE: Record<EstadoAgente, keyof Cores> = {
  idle: 'textoFraco',
  thinking: 'aoVivo',
  working: 'aoVivo',
  waiting: 'atencao',
  replied: 'pronto',
  failed: 'erro',
  sleeping: 'textoFraco',
}

const PAPEL_DA_EXECUCAO: Record<EstadoExecucao, keyof Cores> = {
  queued: 'textoFraco',
  running: 'aoVivo',
  waiting: 'atencao',
  ready: 'pronto',
  failed: 'erro',
  stopped: 'textoFraco',
}

export const estadoDoAgente = (e: EstadoAgente) => ({
  texto: traduz(`agent.${e}`),
  papel: PAPEL_DO_AGENTE[e],
})

export const estadoDaTarefa = (e: EstadoTarefa) => traduz(`task.${e}`)

export const estadoDaExecucao = (e: EstadoExecucao) => ({
  texto: traduz(`run.${e}`),
  papel: PAPEL_DA_EXECUCAO[e],
})
