import type { Cartao } from './cartao'
import type { ExcecaoCanal } from './equipe'
import type { Execucao } from './execucao'
import type { Id } from './id'
import type { Passo } from './passo'

export type TipoConversa = 'channel' | 'direct'

export type ModoResposta = 'chamado' | 'sempre' | 'nunca'

export interface Conversa {
  id: Id
  workspaceId: Id
  tipo: TipoConversa
  nome: string
  descricao: string
  agenteId: Id | null
  permissoes?: ExcecaoCanal[]
  arquivada?: boolean
  rapida?: boolean
  respostas?: Record<Id, ModoResposta>
  criadoEm: number
  naoLidas?: number
  ultimaEm?: number
  previa?: { texto: string; autorTipo: Mensagem['autorTipo']; autorId: Id | null } | null
}

export interface Participante {
  tipo: 'person' | 'agent'
  id: Id
}

export type Parte =
  | { tipo: 'steps'; itens: Passo[] }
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
      acao?: 'criar' | 'alterar' | 'apagar'
    }
  | { tipo: 'proposal'; propostaId: Id }
  | { tipo: 'card'; cartaoId: Id; cartao: Cartao }
  | {
      tipo: 'error'
      texto: string
      codigo?: string
      voltaEm?: number
    }
  | { tipo: 'memory'; memoriaId: Id; texto: string }
  | { tipo: 'page'; paginaId: Id; titulo: string; nova: boolean }
  | { tipo: 'delegation'; delegacaoId: Id }
  | { tipo: 'speech'; conversaId: Id; mensagemId: Id; onde: string }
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

export const TIPOS_DE_PARTE_ANTIGOS: Readonly<Record<string, Parte['tipo']>> = {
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

export const parteEmIngles = (p: Parte): Parte => {
  const novo = TIPOS_DE_PARTE_ANTIGOS[p.tipo as string]
  return novo ? ({ ...p, tipo: novo } as Parte) : p
}

export function kitDaExecucao(
  e: Pick<Execucao, 'passos'>,
): { carregadas: number; sobDemanda: number } | null {
  return e.passos.find((p) => p.kit)?.kit ?? null
}

export interface Mensagem {
  id: Id
  conversaId: Id
  threadId: Id | null
  autorTipo: 'person' | 'agent' | 'system' | 'integration'
  autorId: Id | null
  texto: string
  partes: Parte[]
  execucaoId: Id | null
  criadoEm: number
  respostas?: number
  reacoes?: Reacao[]
}

export const EMOJIS_DE_REACAO = ['👍', '❤️', '😂', '🎉', '👀', '✅', '🙏', '🚀'] as const

export type EmojiDeReacao = (typeof EMOJIS_DE_REACAO)[number]

export interface Reacao {
  emoji: EmojiDeReacao
  quem: { tipo: 'person' | 'agent'; id: Id }[]
}

export interface MensagemAgendada {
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

export function contaEnquete(e: { opcoes: string[]; votos: Record<Id, number[]> }) {
  const porOpcao = e.opcoes.map(() => [] as Id[])
  for (const [quem, escolhas] of Object.entries(e.votos))
    for (const i of escolhas) if (porOpcao[i]) (porOpcao[i] as Id[]).push(quem)
  return { porOpcao, votantes: Object.keys(e.votos).length }
}
