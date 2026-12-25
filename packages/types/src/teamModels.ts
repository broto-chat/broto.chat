import type { BrotoColor } from './appearance'
import { clearAgentData, type ManagementItem } from './management'
import type { Access } from './tools'

export interface ModelMember {
  nome: string
  funcao: string
  cor: BrotoColor
  instrucoes: string
  acessos?: Record<string, Access>
}

export interface TeamModel {
  id: 'desenvolvimento' | 'atendimento' | 'marketing'
  titulo: string
  setor: { nome: string; cor: BrotoColor }
  porque: string
  membros: ModelMember[]
}

export const TEAM_MODELS: TeamModel[] = [
  {
    id: 'desenvolvimento',
    titulo: 'Development team',
    setor: { nome: 'Development', cor: 'turquoise' },
    porque: 'A small team that writes, reviews and tests code, each in their own role.',
    membros: [
      {
        nome: 'Paula',
        funcao: 'Product manager',
        cor: 'ouro',
        instrucoes:
          'You prioritize and organize the work: you turn requests into clear tasks, with criteria, and follow them until they close.',
      },
      {
        nome: 'Teo',
        funcao: 'Dev',
        cor: 'turquoise',
        instrucoes:
          'You program and investigate bugs. Write tests before fixing and explain what changed in a few lines.',
        acessos: { comandos: 'escrever', arquivos: 'escrever' },
      },
      {
        nome: 'Bia',
        funcao: 'QA',
        cor: 'rose',
        instrucoes:
          "You test deliveries and review your colleagues' work. Look for what breaks; do not praise for nothing.",
        acessos: { comandos: 'escrever' },
      },
    ],
  },
  {
    id: 'atendimento',
    titulo: 'Support team',
    setor: { nome: 'Support', cor: 'ouro' },
    porque: 'Who answers customers and who handles what needs research or a person.',
    membros: [
      {
        nome: 'Lia',
        funcao: 'Support',
        cor: 'ouro',
        instrucoes:
          'You answer customers politely and objectively. Before promising a deadline or discount, ask whoever looks after you.',
      },
      {
        nome: 'Ana',
        funcao: 'Research',
        cor: 'bleu',
        instrucoes:
          "You research customers' hard questions, compare sources and deliver a summary with the links used.",
      },
    ],
  },
  {
    id: 'marketing',
    titulo: 'Marketing team',
    setor: { nome: 'Marketing', cor: 'orange' },
    porque: 'Who plans and writes content and who follows the campaign numbers.',
    membros: [
      {
        nome: 'Max',
        funcao: 'Content',
        cor: 'orange',
        instrucoes:
          'You plan and write posts, emails and campaign copy, in a direct tone. Never publish anything without approval.',
      },
      {
        nome: 'Rui',
        funcao: 'Campaign analysis',
        cor: 'violet',
        instrucoes: 'You gather the campaign numbers and say, in a few lines, what worked and what did not.',
      },
    ],
  },
]

export function modelItems(
  m: TeamModel,
  alreadyExist: { setor: (name: string) => boolean; agente: (name: string) => boolean },
  nameDepartment = m.setor.nome,
): ManagementItem[] {
  const items: ManagementItem[] = []
  if (!alreadyExist.setor(nameDepartment))
    items.push({ tipo: 'criar_setor', dados: { nome: nameDepartment, cor: m.setor.cor } })
  for (const x of m.membros) {
    if (alreadyExist.agente(x.nome)) continue
    items.push({
      tipo: 'criar_agente',
      dados: {
        nome: x.nome,
        funcao: x.funcao,
        cor: x.cor,
        instrucoes: x.instrucoes,
        setorNome: nameDepartment,
        ...(x.acessos ? { acessos: x.acessos } : {}),
      },
    })
  }
  return items
}

export interface MemberChoice {
  modelo: string
  nome: string
  funcao?: string
}

export function teamItems(
  m: TeamModel,
  department: { nome: string; exists: boolean },
  choices: MemberChoice[],
): ManagementItem[] {
  if (!choices.length) throw new Error('pick at least one person')
  const used = new Set<string>()
  const items: ManagementItem[] = department.exists
    ? []
    : [{ tipo: 'criar_setor', dados: { nome: department.nome, cor: m.setor.cor } }]
  for (const c of choices) {
    const x = m.membros.find((y) => y.nome === c.modelo)
    if (!x) throw new Error(`${c.modelo} is not part of this template`)
    const data = clearAgentData({
      nome: c.nome,
      funcao: c.funcao?.trim() || x.funcao,
      cor: x.cor,
      instrucoes: x.instrucoes,
      ...(x.acessos ? { acessos: x.acessos } : {}),
    })
    const name = data.nome ?? ''
    if (used.has(name.toLowerCase())) throw new Error(`two people are named ${name}`)
    used.add(name.toLowerCase())
    items.push({ tipo: 'criar_agente', dados: { ...data, nome: name, setorNome: department.nome } })
  }
  return items
}
