import { type PilotTarget, targetProblems } from './contract'

export const PERFORMANCE_MEASURES = [
  'abertura-ms',
  'digitacao-ms',
  'memoria-js-bytes',
  'bundle-bytes',
  'bundle-gzip-bytes',
] as const

export type PerformanceMetric = (typeof PERFORMANCE_MEASURES)[number]

export type Measures = Record<PerformanceMetric, number>

export interface PerformanceReference {
  referencia: number
  folga: number
}

export interface PerformanceEnvironment {
  aviso?: boolean
  medidas: Partial<Record<PerformanceMetric, PerformanceReference>>
}

export interface PerformanceRatchet {
  versao: 1
  rodadas: number
  abertura: { rota: string; pronta: PilotTarget }
  conversaLonga: { rota: string; campo: PilotTarget; teclas: number }
  bundle: { construir: string; pasta: string }
  medidas: Record<PerformanceMetric, PerformanceReference>
  ambientes?: Record<string, PerformanceEnvironment>
}

export interface PerformanceComparison {
  medida: PerformanceMetric
  referencia: number
  medido: number
  limite: number
  piorou: boolean
  melhorou: boolean
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const isPositive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

export function median(values: number[]): number {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  if (!v.length) return Number.NaN
  const middle = Math.floor(v.length / 2)
  return v.length % 2 ? (v[middle] as number) : ((v[middle - 1] as number) + (v[middle] as number)) / 2
}

export function variation(values: number[]): { min: number; max: number; espalhamento: number } {
  const v = values.filter((x) => Number.isFinite(x))
  if (!v.length) return { min: Number.NaN, max: Number.NaN, espalhamento: Number.NaN }
  const min = Math.min(...v)
  const max = Math.max(...v)
  const m = median(v)
  return { min, max, espalhamento: m > 0 ? (max - min) / m : 0 }
}

export function validatePerformanceRatchet(
  raw: unknown,
): { ok: true; catraca: PerformanceRatchet } | { ok: false; erros: string[] } {
  const errors: string[] = []
  const b = (raw ?? {}) as Record<string, unknown>
  if (b.versao !== 1) errors.push('versao must be 1')
  if (!(Number.isInteger(b.rodadas) && (b.rodadas as number) >= 1))
    errors.push('rodadas is an integer from 1 up')
  const opening = (b.abertura ?? {}) as Record<string, unknown>
  if (!isText(opening.rota) || !opening.rota.startsWith('/')) errors.push('abertura.rota starts with /')
  errors.push(...targetProblems(opening.pronta, 'abertura.pronta'))
  const conversation = (b.conversaLonga ?? {}) as Record<string, unknown>
  if (!isText(conversation.rota) || !conversation.rota.startsWith('/'))
    errors.push('conversaLonga.rota starts with /')
  errors.push(...targetProblems(conversation.campo, 'conversaLonga.campo'))
  if (!(Number.isInteger(conversation.teclas) && (conversation.teclas as number) >= 5))
    errors.push('conversaLonga.teclas is an integer from 5 up')
  const bundle = (b.bundle ?? {}) as Record<string, unknown>
  if (!isText(bundle.construir)) errors.push('bundle.construir needs the command that builds the app')
  if (!isText(bundle.pasta)) errors.push('bundle.pasta needs the folder with the built files')
  errors.push(...measureProblems(b.medidas, 'medidas', true))
  if (b.ambientes !== undefined) {
    if (typeof b.ambientes !== 'object' || b.ambientes === null || Array.isArray(b.ambientes))
      errors.push('ambientes is an object with one environment per name')
    else
      for (const [name, raw] of Object.entries(b.ambientes as Record<string, unknown>)) {
        const a = (raw ?? {}) as Record<string, unknown>
        if (!/^[a-z][a-z0-9-]*$/.test(name)) errors.push(`ambientes.${name}: lowercase name, like ci`)
        if (a.aviso !== undefined && typeof a.aviso !== 'boolean')
          errors.push(`ambientes.${name}.aviso is true or false`)
        errors.push(...measureProblems(a.medidas, `ambientes.${name}.medidas`, false))
      }
  }
  if (errors.length) return { ok: false, erros: errors }
  return { ok: true, catraca: b as unknown as PerformanceRatchet }
}

function measureProblems(raw: unknown, where: string, all: boolean): string[] {
  const errors: string[] = []
  const measures = (raw ?? {}) as Record<string, unknown>
  for (const id of PERFORMANCE_MEASURES) {
    if (!all && measures[id] === undefined) continue
    const m = (measures[id] ?? {}) as Record<string, unknown>
    if (!isPositive(m.referencia)) errors.push(`${where}.${id}.referencia must be a positive number`)
    if (!(typeof m.folga === 'number' && m.folga >= 0 && m.folga <= 1))
      errors.push(`${where}.${id}.folga is a fraction from 0 to 1`)
  }
  for (const id of Object.keys(measures))
    if (!(PERFORMANCE_MEASURES as readonly string[]).includes(id))
      errors.push(`${where}.${id}: unknown measure`)
  return errors
}

export function environmentRatchet(
  ratchet: PerformanceRatchet,
  environment: string | undefined,
): { catraca: PerformanceRatchet; aviso: boolean } {
  if (!environment) return { catraca: ratchet, aviso: false }
  const a = ratchet.ambientes?.[environment]
  if (!a)
    throw new Error(
      `ambiente ${environment} fora de broto.desempenho.json; os que existem: ${Object.keys(ratchet.ambientes ?? {}).join(', ') || 'nenhum'}`,
    )
  return { catraca: { ...ratchet, medidas: { ...ratchet.medidas, ...a.medidas } }, aviso: !!a.aviso }
}

export function lowerInEnvironment(
  ratchet: PerformanceRatchet,
  environment: string | undefined,
  measures: Partial<Measures>,
): PerformanceRatchet {
  const a = environment ? ratchet.ambientes?.[environment] : undefined
  if (!environment || !a) return lowerPerformance(ratchet, measures)
  const own = Object.keys(a.medidas) as PerformanceMetric[]
  const lowerHere = Object.fromEntries(own.flatMap((m) => (m in measures ? [[m, measures[m]]] : [])))
  const rest = Object.fromEntries(
    Object.entries(measures).filter(([m]) => !own.includes(m as PerformanceMetric)),
  )
  const effective = environmentRatchet(ratchet, environment).catraca
  const descent = lowerPerformance(effective, lowerHere)
  const fresh = Object.fromEntries(own.map((m) => [m, descent.medidas[m]]))
  const root = lowerPerformance(ratchet, rest)
  return { ...root, ambientes: { ...ratchet.ambientes, [environment]: { ...a, medidas: fresh } } }
}

export const measureLimit = (r: PerformanceReference) => r.referencia * (1 + r.folga)

export function comparePerformance(
  ratchet: PerformanceRatchet,
  measures: Partial<Measures>,
): PerformanceComparison[] {
  return PERFORMANCE_MEASURES.flatMap((measure) => {
    const measured = measures[measure]
    if (measured === undefined || !Number.isFinite(measured)) return []
    const r = ratchet.medidas[measure]
    const limit = measureLimit(r)
    return [
      {
        medida: measure,
        referencia: r.referencia,
        medido: measured,
        limite: limit,
        piorou: measured > limit,
        melhorou: measured < r.referencia,
      },
    ]
  })
}

export function lowerPerformance(
  ratchet: PerformanceRatchet,
  measures: Partial<Measures>,
): PerformanceRatchet {
  const fresh = { ...ratchet.medidas }
  for (const c of comparePerformance(ratchet, measures))
    if (c.melhorou) fresh[c.medida] = { ...fresh[c.medida], referencia: round(c.medida, c.medido) }
  return { ...ratchet, medidas: fresh }
}

export const round = (measure: PerformanceMetric, value: number) =>
  measure.endsWith('-ms') ? Math.round(value * 100) / 100 : Math.round(value)
