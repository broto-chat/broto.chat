import { englishTool } from './renamedTools'

export interface Step {
  texto: string
  estado: 'feito' | 'rodando' | 'falhou' | 'esperando'
  em: number
  busca?: { consulta: string; liberadas: { nome: string; app: string }[] }
  kit?: { carregadas: number; sobDemanda: number }
  ferramenta?: string
}

export const englishSteps = (steps: Step[]): Step[] =>
  steps.map((s) => (s.ferramenta === undefined ? s : { ...s, ferramenta: englishTool(s.ferramenta) }))
