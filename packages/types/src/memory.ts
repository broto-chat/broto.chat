import type { Id } from './id'
import { withTexts } from './lazyTexts'
import type { SkillOrigin } from './skillOrigin'

export interface Memory {
  id: Id
  workspaceId: Id
  agenteId: Id
  texto: string
  origem: 'agent' | 'person'
  estado: 'active' | 'suggested'
  createdBy?: Id
  criadoEm: number
}

export interface Skill {
  id: Id
  workspaceId: Id
  agenteId: Id | null
  nome: string
  titulo: string
  descricao: string
  instrucao: string
  estado?: 'proposed' | 'active'
  versao?: number
  origem?: SkillOrigin
  usos: number
  criadoEm: number
  atualizadoEm: number
}

export interface WikiPage {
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
  proposta: NoteProposal | null
  autorTipo: 'person' | 'agent'
  autorId: Id | null
  editorTipo: 'person' | 'agent'
  editorId: Id | null
  fixada: boolean
  sempre: boolean
  criadoEm: number
  atualizadoEm: number
}

export interface NoteProposal {
  titulo: string
  resumo: string
  corpo: string
  motivo: string
  agenteId: Id
  em: number
}

export const READY_SKILLS: Pick<Skill, 'nome' | 'titulo' | 'descricao' | 'instrucao'>[] = [
  withTexts(
    { nome: 'o-que-ha-de-novo' },
    {
      titulo: 'skills.ready.whatsNew.title',
      descricao: 'skills.ready.whatsNew.description',
      instrucao: 'skills.ready.whatsNew.instructions',
    },
  ),
  withTexts(
    { nome: 'ata' },
    {
      titulo: 'skills.ready.minutes.title',
      descricao: 'skills.ready.minutes.description',
      instrucao: 'skills.ready.minutes.instructions',
    },
  ),
  withTexts(
    { nome: 'plano-da-semana' },
    {
      titulo: 'skills.ready.weekPlan.title',
      descricao: 'skills.ready.weekPlan.description',
      instrucao: 'skills.ready.weekPlan.instructions',
    },
  ),
  withTexts(
    { nome: 'revisar-texto' },
    {
      titulo: 'skills.ready.proofread.title',
      descricao: 'skills.ready.proofread.description',
      instrucao: 'skills.ready.proofread.instructions',
    },
  ),
  withTexts(
    { nome: 'pesquisa-rapida' },
    {
      titulo: 'skills.ready.research.title',
      descricao: 'skills.ready.research.description',
      instrucao: 'skills.ready.research.instructions',
    },
  ),
  withTexts(
    { nome: 'responder-cliente' },
    {
      titulo: 'skills.ready.replyCustomer.title',
      descricao: 'skills.ready.replyCustomer.description',
      instrucao: 'skills.ready.replyCustomer.instructions',
    },
  ),
]
