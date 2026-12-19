import type { EstadoAgente, EstadoExecucao, EstadoTarefa } from '@broto/tipos'
import type { Cores } from './tema'

export const ESTADO_DO_AGENTE: Record<EstadoAgente, { texto: string; papel: keyof Cores }> = {
  parado: { texto: 'disponível', papel: 'textoFraco' },
  pensando: { texto: 'pensando', papel: 'aoVivo' },
  trabalhando: { texto: 'trabalhando', papel: 'aoVivo' },
  esperando: { texto: 'esperando você', papel: 'atencao' },
  respondeu: { texto: 'respondeu', papel: 'pronto' },
  falhou: { texto: 'falhou', papel: 'erro' },
  dormindo: { texto: 'dormindo', papel: 'textoFraco' },
}

export const ESTADO_DA_TAREFA: Record<EstadoTarefa, string> = {
  a_fazer: 'A fazer',
  fazendo: 'Fazendo',
  revisao: 'Para revisar',
  feita: 'Feita',
}

export const ESTADO_DA_EXECUCAO: Record<EstadoExecucao, { texto: string; papel: keyof Cores }> = {
  na_fila: { texto: 'na fila', papel: 'textoFraco' },
  rodando: { texto: 'rodando', papel: 'aoVivo' },
  esperando: { texto: 'esperando', papel: 'atencao' },
  pronta: { texto: 'pronta', papel: 'pronto' },
  falhou: { texto: 'falhou', papel: 'erro' },
  parada: { texto: 'parada', papel: 'textoFraco' },
}
