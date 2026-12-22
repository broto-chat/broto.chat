import type { Id } from './id'
import { comTextos } from './textosLazy'

export interface Memoria {
  id: Id
  workspaceId: Id
  agenteId: Id
  texto: string
  origem: 'agente' | 'pessoa'
  estado: 'active' | 'suggested'
  criadoEm: number
}

export interface Habilidade {
  id: Id
  workspaceId: Id
  agenteId: Id | null
  nome: string
  titulo: string
  descricao: string
  instrucao: string
  estado?: 'proposed' | 'active'
  versao?: number
  usos: number
  criadoEm: number
  atualizadoEm: number
}

export interface PaginaWiki {
  id: Id
  workspaceId: Id
  slug: string
  titulo: string
  corpo: string
  tipo: string
  resumo: string
  tags: string[]
  setorId: Id | null
  estado: 'active' | 'suggested' | 'archived'
  revisadaEm: number
  proposta: PropostaNota | null
  autorTipo: 'pessoa' | 'agente'
  autorId: Id | null
  editorTipo: 'pessoa' | 'agente'
  editorId: Id | null
  fixada: boolean
  sempre: boolean
  criadoEm: number
  atualizadoEm: number
}

export interface PropostaNota {
  titulo: string
  resumo: string
  corpo: string
  motivo: string
  agenteId: Id
  em: number
}

export const HABILIDADES_PRONTAS: Pick<Habilidade, 'nome' | 'titulo' | 'descricao' | 'instrucao'>[] = [
  comTextos(
    { nome: 'o-que-ha-de-novo' },
    {
      titulo: 'skills.ready.whatsNew.title',
      descricao: 'skills.ready.whatsNew.description',
      instrucao: 'skills.ready.whatsNew.instructions',
    },
  ),
  comTextos(
    { nome: 'ata' },
    {
      titulo: 'skills.ready.minutes.title',
      descricao: 'skills.ready.minutes.description',
      instrucao: 'skills.ready.minutes.instructions',
    },
  ),
  comTextos(
    { nome: 'plano-da-semana' },
    {
      titulo: 'skills.ready.weekPlan.title',
      descricao: 'skills.ready.weekPlan.description',
      instrucao: 'skills.ready.weekPlan.instructions',
    },
  ),
  comTextos(
    { nome: 'revisar-texto' },
    {
      titulo: 'skills.ready.proofread.title',
      descricao: 'skills.ready.proofread.description',
      instrucao: 'skills.ready.proofread.instructions',
    },
  ),
  comTextos(
    { nome: 'pesquisa-rapida' },
    {
      titulo: 'skills.ready.research.title',
      descricao: 'skills.ready.research.description',
      instrucao: 'skills.ready.research.instructions',
    },
  ),
  comTextos(
    { nome: 'responder-cliente' },
    {
      titulo: 'skills.ready.replyCustomer.title',
      descricao: 'skills.ready.replyCustomer.description',
      instrucao: 'skills.ready.replyCustomer.instructions',
    },
  ),
]
