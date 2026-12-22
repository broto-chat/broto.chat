export const VALORES_RENOMEADOS = {
  'tasks.state': { a_fazer: 'todo', fazendo: 'doing', revisao: 'review', feita: 'done' },
  'tasks.priority': { baixa: 'low', alta: 'high' },
  'routines.trigger_type': { agenda: 'schedule' },
  'routines.schedule': { 'uma vez': 'once' },
} as const satisfies Record<string, Record<string, string>>

export type CampoDeValor = keyof typeof VALORES_RENOMEADOS

const antigos = new Map<string, ReadonlyMap<string, string>>(
  Object.entries(VALORES_RENOMEADOS).map(([campo, valores]) => [campo, new Map(Object.entries(valores))]),
)

export function valorEmIngles(campo: CampoDeValor, valor: unknown): unknown {
  if (typeof valor !== 'string') return valor
  return antigos.get(campo)?.get(valor) ?? valor
}

export const textoEmIngles = (campo: CampoDeValor, valor: string) => valorEmIngles(campo, valor) as string
