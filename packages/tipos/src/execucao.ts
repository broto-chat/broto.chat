import type { ErroContaIa } from './erroConta'
import type { Id } from './id'
import type { Passo } from './passo'
import type { Provedor } from './provedores'

export type EstadoExecucao = 'queued' | 'running' | 'waiting' | 'ready' | 'failed' | 'stopped'

export interface Execucao {
  id: Id
  workspaceId: Id
  agenteId: Id
  conversaId: Id | null
  threadId: Id | null
  tarefaId: Id | null
  rotinaId: Id | null
  pessoaId: Id | null
  pedido: string
  titulo: string
  estado: EstadoExecucao
  passos: Passo[]
  tokensEntrada: number
  tokensSaida: number
  erro: string | null
  erroConta?: ErroContaIa
  delegacaoId: Id | null
  tentativas: number
  tentarEm: number | null
  reservada?: boolean
  provedor: Provedor | null
  modelo: string | null
  contaId: Id | null
  segundoPlano?: boolean
  criadoEm: number
  atualizadoEm: number
}

export type TipoEvento = 'message' | 'webhook' | 'routine' | 'task' | 'continue' | 'redo'

export type EstadoEventoEntrada = 'pending' | 'processing' | 'done' | 'failed' | 'discarded'

export interface EventoEntrada {
  id: Id
  workspaceId: Id
  agenteId: Id
  tipo: TipoEvento
  chave: string | null
  conversaId: Id | null
  threadId: Id | null
  pessoaId: Id | null
  tarefaId: Id | null
  rotinaId: Id | null
  texto: string
  titulo: string
  estado: EstadoEventoEntrada
  execucaoId: Id | null
  prontoEm: number
  criadoEm: number
}

export type EstadoDelegacao =
  'sent' | 'working' | 'needs_info' | 'completed' | 'failed' | 'expired' | 'canceled'

export const DELEGACAO_ABERTA: EstadoDelegacao[] = ['sent', 'working', 'needs_info']

export interface Delegacao {
  id: Id
  workspaceId: Id
  deAgenteId: Id
  paraAgenteId: Id
  origemExecucaoId: Id
  chamadaId: string
  execucaoId: Id | null
  conversaId: Id | null
  pedido: string
  contexto: string
  espera: boolean
  estado: EstadoDelegacao
  resultado: string
  erro: string | null
  profundidade: number
  cadeia: Id[]
  prazoEm: number
  criadoEm: number
  atualizadoEm: number
}

export type Risco = 'baixo' | 'medio' | 'alto'

export interface Aprovacao {
  id: Id
  versao?: string
  workspaceId: Id
  execucaoId: Id
  agenteId: Id
  conversaId: Id | null
  ferramenta: string
  argumentos: Record<string, unknown>
  titulo: string
  resumo: string
  risco: Risco
  motivo: string
  liberavel: boolean
  reservada?: boolean
  irreversivel?: boolean
  estado: 'pending' | 'approved' | 'declined' | 'expired'
  decididaPor: Id | null
  decididaEm: number | null
  decididaOnde?: LugarDecisao | null
  decididaMetodo?: MetodoDecisao | null
  segurouMs?: number | null
  expiradaEm?: number | null
  resposta?: string | null
  criadoEm: number
}

export type LugarDecisao = 'conversation' | 'inbox' | 'phone' | 'notch' | 'telegram'

export type MetodoDecisao = 'tap' | 'hold' | 'hold_keyboard' | 'two_step'

export const SEGURAR_MIN_MS = 1000
