import type { EstadoAgente, EstadoExecucao, EstadoTarefa } from '@broto/tipos'
import { t } from '@/comum/i18n'
import type { Cores } from './tema'

const PAPEL_DO_AGENTE: Record<EstadoAgente, keyof Cores> = {
  parado: 'textoFraco',
  pensando: 'aoVivo',
  trabalhando: 'aoVivo',
  esperando: 'atencao',
  respondeu: 'pronto',
  falhou: 'erro',
  dormindo: 'textoFraco',
}

const PAPEL_DA_EXECUCAO: Record<EstadoExecucao, keyof Cores> = {
  na_fila: 'textoFraco',
  rodando: 'aoVivo',
  esperando: 'atencao',
  pronta: 'pronto',
  falhou: 'erro',
  parada: 'textoFraco',
}

export const estadoDoAgente = (e: EstadoAgente) => ({ texto: t(`agent.${e}`), papel: PAPEL_DO_AGENTE[e] })

export const estadoDaTarefa = (e: EstadoTarefa) => t(`task.${e}`)

export const estadoDaExecucao = (e: EstadoExecucao) => ({
  texto: t(`run.${e}`),
  papel: PAPEL_DA_EXECUCAO[e],
})
