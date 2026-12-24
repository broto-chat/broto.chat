import type { ComponentType, ReactNode } from 'react'

export interface ContextoDaCasca {
  painelAberto: boolean
  alternaPainel: () => void
  novoAgente: () => void
}

export type Parametros = Record<string, string | undefined>

export interface RotaDaFuncao {
  padrao: string
  tela: (p: Parametros, casca: ContextoDaCasca) => ReactNode
}

export interface PaginaDaFuncao {
  nome: string
  prefixos?: string[]
  exatas?: string[]
}

export interface Funcao {
  ids: string[]
  paginas: PaginaDaFuncao[]
  rotas: RotaDaFuncao[]
  faixas?: ComponentType<{ rota: string }>[]
  fundo?: ComponentType[]
  rodapeDaLista?: ComponentType[]
  useNaCasca?: () => void
}
