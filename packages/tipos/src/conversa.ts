import type { Cartao } from './cartao'
import type { ExcecaoCanal } from './equipe'
import type { Execucao } from './execucao'
import type { Id } from './id'
import type { Passo } from './passo'

export type TipoConversa = 'canal' | 'direta'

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
  tipo: 'pessoa' | 'agente'
  id: Id
}

export type Parte =
  | { tipo: 'passos'; itens: Passo[] }
  | { tipo: 'entrega'; entregaId: Id; titulo: string; formato: string; resumo: string }
  | { tipo: 'aprovacao'; aprovacaoId: Id }
  | {
      tipo: 'mudanca'
      titulo: string
      antes: string
      depois: string
      motivo: string
      desfeita?: boolean
      mudancaId?: Id
      acao?: 'criar' | 'alterar' | 'apagar'
    }
  | { tipo: 'proposta'; propostaId: Id }
  | { tipo: 'cartao'; cartaoId: Id; cartao: Cartao }
  | {
      tipo: 'erro'
      texto: string
      codigo?: string
      conta?: string
      voltaEm?: number
    }
  | { tipo: 'memoria'; memoriaId: Id; texto: string }
  | { tipo: 'pagina'; paginaId: Id; titulo: string; nova: boolean }
  | { tipo: 'delegacao'; delegacaoId: Id }
  | { tipo: 'fala'; conversaId: Id; mensagemId: Id; onde: string }
  | {
      tipo: 'enquete'
      pergunta: string
      opcoes: string[]
      multipla: boolean
      votos: Record<Id, number[]>
      fechaEm: number
      fechada: boolean
    }
  | {
      tipo: 'escolhas'
      pergunta: string
      opcoes: string[]
      resposta?: { pessoaId: Id; opcao: number; em: number }
    }
  | {
      tipo: 'anexo'
      id: Id
      nome: string
      mime: string
      tamanho: number
      voz?: { duracaoMs: number; transcrita: boolean }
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
  autorTipo: 'pessoa' | 'agente' | 'sistema' | 'integracao'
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
  quem: { tipo: 'pessoa' | 'agente'; id: Id }[]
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
