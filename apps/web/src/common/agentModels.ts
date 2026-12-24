import type { Access, BrotoColor } from '@broto/types'
import type { Key } from './i18n'

export interface AgentModelsModelOfAgent {
  id: string
  nome: string
  funcao: Key | null
  cor: BrotoColor
  instrucoes: Key | null
  acessos?: Record<string, Access>
}

export const MODELS: AgentModelsModelOfAgent[] = [
  { id: 'zero', nome: '', funcao: null, cor: 'ouro', instrucoes: null },
  {
    id: 'atendimento',
    nome: 'Seiva',
    funcao: 'newAgent.template.support.role',
    cor: 'ouro',
    instrucoes: 'newAgent.template.support.instructions',
  },
  {
    id: 'dev',
    nome: 'Teo',
    funcao: 'newAgent.template.dev.role',
    cor: 'turquoise',
    instrucoes: 'newAgent.template.dev.instructions',
    acessos: { comandos: 'escrever' },
  },
  {
    id: 'pesquisa',
    nome: 'Ana',
    funcao: 'newAgent.template.research.role',
    cor: 'bleu',
    instrucoes: 'newAgent.template.research.instructions',
  },
  {
    id: 'financeiro',
    nome: 'Rui',
    funcao: 'newAgent.template.finance.role',
    cor: 'violet',
    instrucoes: 'newAgent.template.finance.instructions',
  },
  {
    id: 'vendas',
    nome: 'Max',
    funcao: 'newAgent.template.sales.role',
    cor: 'orange',
    instrucoes: 'newAgent.template.sales.instructions',
  },
  {
    id: 'qa',
    nome: 'Bia',
    funcao: 'newAgent.template.qa.role',
    cor: 'rose',
    instrucoes: 'newAgent.template.qa.instructions',
    acessos: { comandos: 'escrever' },
  },
]
