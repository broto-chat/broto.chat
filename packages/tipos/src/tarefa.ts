import type { EstadoExecucao } from './execucao'
import type { Id } from './id'

export type EstadoTarefa = 'a_fazer' | 'fazendo' | 'revisao' | 'feita'

export interface Tarefa {
  id: Id
  workspaceId: Id
  numero: number
  titulo: string
  descricao: string
  estado: EstadoTarefa
  agenteId: Id | null
  criadaPor: Id | null
  conversaId: Id | null
  prazo: number | null
  prioridade: Prioridade
  arquivada: boolean
  comentarios: ComentarioTarefa[]
  plano: ItemPlano[]
  progresso: RegistroProgresso[]
  provas: ProvaTarefa[]
  continuar: boolean
  voltas: number
  criadoEm: number
  atualizadoEm: number
}

export interface ItemPlano {
  id: Id
  texto: string
  feito: boolean
  verificacao: string
}

export interface RegistroProgresso {
  em: number
  texto: string
}

export interface ProvaTarefa {
  id: Id
  tipo: 'imagem' | 'video' | 'estados' | 'saida'
  titulo: string
  funcao?: string
  entregaId?: Id
  texto?: string
  em: number
}

export interface TransicaoEstado {
  de: string
  para: string
  acao: string
}

export function leEstados(texto: string): { transicoes: TransicaoEstado[]; erros: string[] } {
  const transicoes: TransicaoEstado[] = []
  const erros: string[] = []
  texto.split('\n').forEach((bruta, i) => {
    const l = bruta.trim()
    if (!l) return
    const seta = l.indexOf('->')
    const de = seta > 0 ? l.slice(0, seta).trim() : ''
    const resto = seta > 0 ? l.slice(seta + 2) : ''
    const doisPontos = resto.indexOf(':')
    const para = (doisPontos >= 0 ? resto.slice(0, doisPontos) : resto).trim()
    const acao = doisPontos >= 0 ? resto.slice(doisPontos + 1).trim() : ''
    if (!de || !para) erros.push(`line ${i + 1}: use "from -> to: action"`)
    else transicoes.push({ de, para, acao })
  })
  return { transicoes, erros }
}

export interface Efeito {
  id: Id
  execucaoId: Id
  chamadaId: string
  ferramenta: string
  estado: 'fazendo' | 'feito' | 'falhou'
  resultado: string
  criadoEm: number
  atualizadoEm: number
}

export function mesmaLembranca(a: string, b: string) {
  const norma = (t: string) =>
    t
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  const x = norma(a)
  const y = norma(b)
  if (!x || !y) return false
  return x === y || (Math.min(x.length, y.length) >= 12 && (x.includes(y) || y.includes(x)))
}

export const MAX_VOLTAS_TAREFA = 8

export type Prioridade = 'baixa' | 'normal' | 'alta'

export interface ComentarioTarefa {
  id: Id
  autorTipo: 'pessoa' | 'agente'
  autorId: Id | null
  texto: string
  em: number
}

export interface Rotina {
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
  ultimoEstado: EstadoExecucao | null
  gatilho: 'agenda' | 'webhook' | 'github'
  token: string | null
  temEndereco: boolean
  criadoEm: number
}

export interface Entrega {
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
