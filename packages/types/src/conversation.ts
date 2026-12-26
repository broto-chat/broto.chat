import type { Card } from './card'
import type { Id } from './id'
import type { Run } from './run'
import { englishSteps, type Step } from './step'
import type { ChannelException } from './team'

export type ConversationType = 'channel' | 'direct'

export type ResponseMode = 'chamado' | 'sempre' | 'nunca'

export interface Conversation {
  id: Id
  workspaceId: Id
  tipo: ConversationType
  nome: string
  descricao: string
  agenteId: Id | null
  permissoes?: ChannelException[]
  arquivada?: boolean
  rapida?: boolean
  respostas?: Record<Id, ResponseMode>
  criadoEm: number
  naoLidas?: number
  ultimaEm?: number
  previa?: { texto: string; autorTipo: Message['autorTipo']; autorId: Id | null } | null
}

export interface Participant {
  tipo: 'person' | 'agent'
  id: Id
}

export type Part =
  | { tipo: 'steps'; itens: Step[] }
  | { tipo: 'delivery'; entregaId: Id; titulo: string; formato: string; resumo: string }
  | { tipo: 'approval'; aprovacaoId: Id }
  | {
      tipo: 'change'
      titulo: string
      antes: string
      depois: string
      motivo: string
      desfeita?: boolean
      mudancaId?: Id
      rotinaId?: Id
      createdAgentId?: Id
      acao?: 'criar' | 'alterar' | 'apagar'
    }
  | { tipo: 'proposal'; propostaId: Id }
  | { tipo: 'card'; cartaoId: Id; cartao: Card }
  | {
      tipo: 'error'
      texto: string
      codigo?: string
      voltaEm?: number
      provedor?: string
      agentId?: Id
      waiting?: boolean
      runId?: Id
      askerId?: Id
      asked?: boolean
    }
  | { tipo: 'memory'; memoriaId: Id; texto: string; createdBy?: Id }
  | { tipo: 'page'; paginaId: Id; titulo: string; nova: boolean }
  | { tipo: 'delegation'; delegacaoId: Id }
  | { tipo: 'speech'; conversaId: Id; mensagemId: Id; onde: string }
  | { tipo: 'unanswered'; runId: Id; agentId: Id; askerId: Id | null; cut?: boolean; asked?: boolean }
  | { tipo: 'stopped'; runId: Id; agentId: Id; personId: Id; askerId: Id | null; asked?: boolean }
  | {
      tipo: 'poll'
      pergunta: string
      opcoes: string[]
      multipla: boolean
      votos: Record<Id, number[]>
      fechaEm: number
      fechada: boolean
    }
  | {
      tipo: 'choices'
      pergunta: string
      opcoes: string[]
      resposta?: { pessoaId: Id; opcao: number; em: number }
    }
  | {
      tipo: 'attachment'
      id: Id
      nome: string
      mime: string
      tamanho: number
      voz?: { duracaoMs: number; transcrita: boolean }
    }

export const OLD_PART_TYPES: Readonly<Record<string, Part['tipo']>> = {
  passos: 'steps',
  entrega: 'delivery',
  aprovacao: 'approval',
  mudanca: 'change',
  proposta: 'proposal',
  cartao: 'card',
  erro: 'error',
  memoria: 'memory',
  pagina: 'page',
  delegacao: 'delegation',
  fala: 'speech',
  enquete: 'poll',
  escolhas: 'choices',
  anexo: 'attachment',
}

export const englishPart = (p: Part): Part => {
  const fresh = OLD_PART_TYPES[p.tipo as string]
  const part = fresh ? ({ ...p, tipo: fresh } as Part) : p
  return part.tipo === 'steps' ? { ...part, itens: englishSteps(part.itens) } : part
}

export const isWaiting = (m: { partes: Part[] }) => m.partes.some((p) => p.tipo === 'error' && !!p.waiting)

export function runKit(e: Pick<Run, 'passos'>): { carregadas: number; sobDemanda: number } | null {
  return e.passos.find((p) => p.kit)?.kit ?? null
}

export interface Message {
  id: Id
  conversaId: Id
  threadId: Id | null
  autorTipo: 'person' | 'agent' | 'system' | 'integration'
  autorId: Id | null
  texto: string
  partes: Part[]
  execucaoId: Id | null
  criadoEm: number
  respostas?: number
  reacoes?: Reaction[]
}

export const REACTION_EMOJIS = ['👍', '❤️', '😂', '🎉', '👀', '✅', '🙏', '🚀'] as const

export type ReactionEmoji = (typeof REACTION_EMOJIS)[number]

export interface Reaction {
  emoji: ReactionEmoji
  quem: { tipo: 'person' | 'agent'; id: Id }[]
}

export interface ScheduledMessage {
  id: Id
  workspaceId: Id
  conversaId: Id
  threadId: Id | null
  pessoaId: Id
  texto: string
  quando: number
  estado: 'scheduled' | 'sent' | 'canceled' | 'failed'
  motivo: string | null
  mensagemId: Id | null
  criadoEm: number
  enviadaEm: number | null
}

export function countPoll(e: { opcoes: string[]; votos: Record<Id, number[]> }) {
  const byOption = e.opcoes.map(() => [] as Id[])
  for (const [who, choices] of Object.entries(e.votos))
    for (const i of choices) if (byOption[i]) (byOption[i] as Id[]).push(who)
  return { porOpcao: byOption, votantes: Object.keys(e.votos).length }
}
