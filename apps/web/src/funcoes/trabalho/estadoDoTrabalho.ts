import type { RunState } from '@broto/types'
import type { Chave } from '../../comum/i18n'

export interface EstadoDoTrabalho {
  rotulo: Chave
  papel: 'ao-vivo' | 'atencao' | 'neutro'
}

const ESTADOS: Partial<Record<RunState, EstadoDoTrabalho>> = {
  running: { rotulo: 'work.operation.state.running', papel: 'ao-vivo' },
  waiting: { rotulo: 'work.operation.state.waiting', papel: 'atencao' },
  queued: { rotulo: 'work.operation.state.queued', papel: 'neutro' },
}

export const estadoDoTrabalho = (estado: RunState): EstadoDoTrabalho | null => ESTADOS[estado] ?? null
