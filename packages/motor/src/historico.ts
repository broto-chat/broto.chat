export interface Chamada {
  id: string
  nome: string
  argumentos: Record<string, unknown>
}

export interface Resultado {
  chamadaId: string
  nome: string
  conteudo: string
  erro?: boolean
  imagem?: string
  imagemTipo?: string
  referencias?: string[]
}

export function aliviaImagens(turnos: Turno[]): Turno[] {
  let viu = false
  for (let i = turnos.length - 1; i >= 0; i--) {
    const t = turnos[i]
    if (t?.papel !== 'ferramenta') continue
    for (const r of t.resultados) {
      if (!r.imagem) continue
      if (viu) {
        delete r.imagem
        delete r.imagemTipo
        r.conteudo = `${r.conteudo} (foto antiga da tela, omitida)`
      }
      viu = true
    }
  }
  return turnos
}

export type Turno =
  | { papel: 'usuario'; texto: string }
  | { papel: 'assistente'; texto: string; chamadas: Chamada[] }
  | { papel: 'ferramenta'; resultados: Resultado[] }

export interface DefinicaoFerramenta {
  nome: string
  descricao: string
  parametros: Record<string, unknown>
  adiada?: boolean
}

export interface Resposta {
  texto: string
  chamadas: Chamada[]
  uso: { entrada: number; saida: number }
}

export interface Pedido {
  sistema: string
  turnos: Turno[]
  ferramentas: DefinicaoFerramenta[]
  modelo: string
  esforco: 'baixo' | 'medio' | 'alto'
  pasta: string
  ponte?: {
    url: string
    token: string
    semNativas?: string[]
  }
  sinal?: AbortSignal
  leve?: boolean
}

export interface Provedor {
  responde(p: Pedido): Promise<Resposta>
}
