import type { Id } from './id'
import type { Passo } from './passo'
import type { Provedor } from './provedores'

export type EstadoExecucao = 'na_fila' | 'rodando' | 'esperando' | 'pronta' | 'falhou' | 'parada'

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

export type TipoEvento = 'mensagem' | 'webhook' | 'rotina' | 'tarefa' | 'continuar' | 'refazer'

export type EstadoEventoEntrada = 'pendente' | 'processando' | 'feito' | 'falhou' | 'descartado'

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
  'enviada' | 'trabalhando' | 'precisa_info' | 'concluida' | 'falhou' | 'expirou' | 'cancelada'

export const DELEGACAO_ABERTA: EstadoDelegacao[] = ['enviada', 'trabalhando', 'precisa_info']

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
  estado: 'pendente' | 'aprovada' | 'recusada' | 'expirada'
  decididaPor: Id | null
  decididaEm: number | null
  decididaOnde?: LugarDecisao | null
  decididaMetodo?: MetodoDecisao | null
  segurouMs?: number | null
  expiradaEm?: number | null
  resposta?: string | null
  criadoEm: number
}

export type LugarDecisao = 'conversa' | 'caixa' | 'celular' | 'notch' | 'telegram'

export type MetodoDecisao = 'toque' | 'segurar' | 'segurar_teclado' | 'dois_passos'

export const SEGURAR_MIN_MS = 1000
