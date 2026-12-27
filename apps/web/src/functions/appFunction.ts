import type { ComponentType, ReactNode } from 'react'

export interface ShellContext {
  painelAberto: boolean
  alternaPainel: () => void
  novoAgente: () => void
}

export type RouteParams = Record<string, string | undefined>

export interface FunctionRoute {
  padrao: string
  tela: (p: RouteParams, shell: ShellContext) => ReactNode
}

export interface FunctionPage {
  nome: string
  prefixos?: string[]
  exatas?: string[]
}

export interface AppFunction {
  ids: string[]
  paginas: FunctionPage[]
  rotas: FunctionRoute[]
  faixas?: ComponentType<{ route: string }>[]
  fundo?: ComponentType[]
  rodapeDaLista?: ComponentType[]
  useNaCasca?: () => void
}
