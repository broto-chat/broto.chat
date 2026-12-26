import type { Id } from './id'
import type { RunState } from './run'

export type TaskState = 'todo' | 'doing' | 'review' | 'done'

export interface Task {
  id: Id
  workspaceId: Id
  numero: number
  titulo: string
  descricao: string
  estado: TaskState
  agenteId: Id | null
  criadaPor: Id | null
  conversaId: Id | null
  prazo: number | null
  prioridade: Priority
  arquivada: boolean
  comentarios: TaskComment[]
  plano: TaskPlanItem[]
  progresso: ProgressRecord[]
  provas: TaskProof[]
  continuar: boolean
  voltas: number
  criadoEm: number
  atualizadoEm: number
}

export interface TaskPlanItem {
  id: Id
  texto: string
  feito: boolean
  verificacao: string
}

export interface ProgressRecord {
  em: number
  texto: string
}

export interface TaskProof {
  id: Id
  tipo: 'imagem' | 'video' | 'estados' | 'saida'
  titulo: string
  funcao?: string
  entregaId?: Id
  texto?: string
  em: number
}

export interface StateTransition {
  de: string
  para: string
  acao: string
}

export function readStates(text: string): { transicoes: StateTransition[]; erros: string[] } {
  const transitions: StateTransition[] = []
  const errors: string[] = []
  text.split('\n').forEach((raw, i) => {
    const l = raw.trim()
    if (!l) return
    const arrow = l.indexOf('->')
    const ofOf = arrow > 0 ? l.slice(0, arrow).trim() : ''
    const rest = arrow > 0 ? l.slice(arrow + 2) : ''
    const colon = rest.indexOf(':')
    const target = (colon >= 0 ? rest.slice(0, colon) : rest).trim()
    const action = colon >= 0 ? rest.slice(colon + 1).trim() : ''
    if (!ofOf || !target) errors.push(`line ${i + 1}: use "from -> to: action"`)
    else transitions.push({ de: ofOf, para: target, acao: action })
  })
  return { transicoes: transitions, erros: errors }
}

export interface Effect {
  id: Id
  execucaoId: Id
  chamadaId: string
  ferramenta: string
  estado: 'doing' | 'done' | 'failed'
  resultado: string
  criadoEm: number
  atualizadoEm: number
}

export function sameMemory(a: string, b: string) {
  const norm = (t: string) =>
    t
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  const x = norm(a)
  const y = norm(b)
  if (!x || !y) return false
  return x === y || (Math.min(x.length, y.length) >= 12 && (x.includes(y) || y.includes(x)))
}

export const MAX_TASK_ROUNDS = 8

export type Priority = 'low' | 'normal' | 'high'

export interface TaskComment {
  id: Id
  autorTipo: 'person' | 'agent'
  autorId: Id | null
  texto: string
  em: number
}

export interface Routine {
  id: Id
  workspaceId: Id
  agenteId: Id
  nome: string
  quando: string
  instrucao: string
  conversaId: Id | null
  ativa: boolean
  proximaEm: number | null
  ultimaEm: number | null
  ultimoEstado: RunState | null
  gatilho: 'schedule' | 'webhook' | 'github'
  token: string | null
  temEndereco: boolean
  trustedSource?: boolean
  limitedTo?: Id
  stoppedAt?: number
  createdBy?: Id
  criadoEm: number
}

export interface Delivery {
  id: Id
  workspaceId: Id
  agenteId: Id
  execucaoId: Id | null
  titulo: string
  formato: string
  caminho: string
  tamanho: number
  fixada: boolean
  criadoEm: number
}
