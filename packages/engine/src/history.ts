import { englishTool } from '@broto/types'

export interface Call {
  id: string
  nome: string
  argumentos: Record<string, unknown>
  invalid?: true
}

export interface Result {
  chamadaId: string
  nome: string
  conteudo: string
  erro?: boolean
  imagem?: string
  imagemTipo?: string
  referencias?: string[]
}

export function relieveImages(turns: Turn[]): Turn[] {
  let saw = false
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i]
    if (t?.papel !== 'ferramenta') continue
    for (const r of t.resultados) {
      if (!r.imagem) continue
      if (saw) {
        delete r.imagem
        delete r.imagemTipo
        r.conteudo = `${r.conteudo} (foto antiga da tela, omitida)`
      }
      saw = true
    }
  }
  return turns
}

export type Turn =
  | { papel: 'usuario'; texto: string; carried?: string }
  | { papel: 'assistente'; texto: string; chamadas: Call[]; replay?: Replay | undefined }
  | { papel: 'ferramenta'; resultados: Result[] }

export interface ToolDefinition {
  nome: string
  descricao: string
  parametros: Record<string, unknown>
  adiada?: boolean
}

export interface Replay {
  model: string
  items: unknown[]
}

export interface ResponseRecord {
  texto: string
  chamadas: Call[]
  replay?: Replay
  cut?: true
  stopped?: true
  uso: { entrada: number; saida: number }
}

export interface RequestRecord {
  sistema: string
  turnos: Turn[]
  ferramentas: ToolDefinition[]
  modelo: string
  esforco: 'low' | 'medium' | 'high'
  pasta: string
  ponte?: {
    url: string
    token: string
    semNativas?: string[]
  }
  sinal?: AbortSignal
  leve?: boolean
  keepModel?: boolean
}

export interface Provider {
  responde(p: RequestRecord): Promise<ResponseRecord>
}

export const englishTurns = (turns: Turn[]): Turn[] =>
  turns.map((t) =>
    t.papel === 'assistente'
      ? { ...t, chamadas: t.chamadas.map((c) => ({ ...c, nome: englishTool(c.nome) })) }
      : t.papel === 'ferramenta'
        ? { ...t, resultados: t.resultados.map((r) => ({ ...r, nome: englishTool(r.nome) })) }
        : t,
  )
