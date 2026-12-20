import type { DetailedHTMLProps, HTMLAttributes } from 'react'

interface BrotoPetAttrs extends DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> {
  state?: string
  expression?: string
  color?: string
  size?: number | string
  follow?: boolean
  look?: string
  interactive?: boolean
  frozen?: number | string
  acessorio?: string
  semente?: string
}

export interface BrotoPetElement extends HTMLElement {
  reage?: (r: string, segundos?: number) => void
}

export interface ReacaoBroto {
  id: string
  nome: string
  grupo: 'olhar' | 'corpo' | 'ponteiro' | 'plataforma' | 'emocao'
  quando: string
  duracao: number
  segue: boolean
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'broto-pet': BrotoPetAttrs
    }
  }
}
