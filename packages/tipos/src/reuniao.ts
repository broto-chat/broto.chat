import type { Id } from './id'

export type EstadoReuniao = 'gravando' | 'resumindo' | 'pronta' | 'falhou'

export type LadoDaFala = 'eu' | 'outros'

export interface EventoDaReuniao {
  id: string
  provedor: 'google'
  link: string | null
  participantes: { nome: string | null; email: string }[]
  serie?: string | null
}

export interface Reuniao {
  id: Id
  workspaceId: Id
  pessoaId: Id
  titulo: string
  inicio: number
  fim: number | null
  estado: EstadoReuniao
  notas: string
  notasInicio: string
  serie: string | null
  resumo: string | null
  modelo: ModeloReuniao
  erro: string | null
  evento: EventoDaReuniao | null
  criadaEm: number
}

export interface TrechoReuniao {
  id: Id
  reuniaoId: Id
  quem: LadoDaFala
  inicioMs: number
  fimMs: number
  texto: string
}

export const TRECHO_REUNIAO_MINIMO_MS = 3000
export const TRECHO_REUNIAO_ALVO_MS = 20_000
export const TRECHO_REUNIAO_MAXIMO_MS = 25_000
export const REUNIAO_MAXIMA_MS = 4 * 60 * 60_000

export interface EventoAgenda {
  id: string
  titulo: string
  inicio: number
  fim: number
  diaInteiro: boolean
  link: string | null
  participantes: { nome: string | null; email: string }[]
  recusado: boolean
  reuniaoId: string | null
  serie?: string | null
}

export interface SituacaoAgenda {
  disponivel: boolean
  conectada: boolean
  email: string | null
  eventos: EventoAgenda[]
  erro: string | null
}

export const AVISO_REUNIAO_ANTES_MS = 5 * 60_000

export type ModeloReuniao = 'geral' | 'daily' | 'um-a-um' | 'cliente' | 'entrevista' | 'planejamento'

export const MODELOS_REUNIAO: { id: ModeloReuniao; nome: string; secoes: string }[] = [
  {
    id: 'geral',
    nome: 'Geral',
    secoes:
      'um "### " para cada assunto discutido; "### Decisões", só se houve alguma; "### Próximos passos"',
  },
  {
    id: 'daily',
    nome: 'Daily',
    secoes:
      'um "### " por pessoa que falou, com o que fez, o que vai fazer e o que a bloqueia; "### Bloqueios" juntando os que precisam de ajuda; "### Próximos passos"',
  },
  {
    id: 'um-a-um',
    nome: '1:1',
    secoes:
      '"### Como está", com o clima e o que preocupa; um "### " para cada assunto; "### Feedback", nos dois sentidos, só se houve; "### Combinados"',
  },
  {
    id: 'cliente',
    nome: 'Conversa com cliente',
    secoes:
      '"### Contexto do cliente"; "### Dores e necessidades"; "### Objeções e dúvidas"; "### Interesse e orçamento", só o que foi dito; "### Próximos passos"',
  },
  {
    id: 'entrevista',
    nome: 'Entrevista',
    secoes:
      '"### Sobre a pessoa", com a trajetória que ela contou; "### Pontos fortes"; "### Pontos de atenção"; "### Perguntas dela"; "### Próximos passos"',
  },
  {
    id: 'planejamento',
    nome: 'Planejamento',
    secoes:
      '"### Objetivo"; "### Opções discutidas"; "### Decisões"; "### Riscos", só se apareceram; "### Próximos passos", com responsável e prazo',
  },
]

export interface PerguntaReuniao {
  pergunta: string
  resposta: string
}

export interface AudioDeReuniao {
  id: Id
  reuniaoId: Id
  quem: LadoDaFala
  inicioMs: number
  fimMs: number
  tipo: string
  estado: 'pendente' | 'feito' | 'vazio' | 'falhou'
  tentativas: number
  erro: string | null
  criadoEm: number
}

export const TENTATIVAS_DO_TRECHO = 6
export const DIAS_DO_AUDIO_DA_REUNIAO = 30

export interface AcaoDeReuniao {
  id: Id
  reuniaoId: Id
  texto: string
  dono: string | null
  prazo: string | null
  feita: boolean
  tarefaId: Id | null
  criadaEm: number
}

export interface ResumoDeReuniao {
  id: Id
  modelo: ModeloReuniao
  texto: string
  criadoEm: number
}

export interface ResumoAntes {
  abertura: string
  pontos: string[]
  de: { id: Id; titulo: string; inicio: number }[]
}
