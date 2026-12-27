import { DEFAULT_PERFORMANCE, type PilotTarget, targetProblems } from './contract'
import { normalizePerformance } from './contractLegacy'

export const PERFORMANCE_MEASURES = [
  'opening-ms',
  'typing-ms',
  'js-memory-bytes',
  'bundle-bytes',
  'bundle-gzip-bytes',
] as const

export type PerformanceMetric = (typeof PERFORMANCE_MEASURES)[number]

export type Measures = Record<PerformanceMetric, number>

export interface PerformanceReference {
  reference: number
  slack: number
}

export interface PerformanceEnvironment {
  warning?: boolean
  measures: Partial<Record<PerformanceMetric, PerformanceReference>>
}

export interface PerformanceRatchet {
  version: 1
  rounds: number
  opening: { route: string; ready: PilotTarget }
  longConversation: { route: string; field: PilotTarget; keys: number }
  bundle: { build: string; folder: string }
  measures: Record<PerformanceMetric, PerformanceReference>
  environments?: Record<string, PerformanceEnvironment>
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
  input: unknown,
): { ok: true; catraca: PerformanceRatchet } | { ok: false; erros: string[] } {
  const errors: string[] = []
  const b = (normalizePerformance(input) ?? {}) as Record<string, unknown>
  if (b.version !== 1) errors.push('version must be 1')
  if (!(Number.isInteger(b.rounds) && (b.rounds as number) >= 1))
    errors.push('rounds is an integer from 1 up')
  const opening = (b.opening ?? {}) as Record<string, unknown>
  if (!isText(opening.route) || !opening.route.startsWith('/')) errors.push('opening.route starts with /')
  errors.push(...targetProblems(opening.ready, 'opening.ready'))
  const conversation = (b.longConversation ?? {}) as Record<string, unknown>
  if (!isText(conversation.route) || !conversation.route.startsWith('/'))
    errors.push('longConversation.route starts with /')
  errors.push(...targetProblems(conversation.field, 'longConversation.field'))
  if (!(Number.isInteger(conversation.keys) && (conversation.keys as number) >= 5))
    errors.push('longConversation.keys is an integer from 5 up')
  const bundle = (b.bundle ?? {}) as Record<string, unknown>
  if (!isText(bundle.build)) errors.push('bundle.build needs the command that builds the app')
  if (!isText(bundle.folder)) errors.push('bundle.folder needs the folder with the built files')
  errors.push(...measureProblems(b.measures, 'measures', true))
  if (b.environments !== undefined) {
    if (typeof b.environments !== 'object' || b.environments === null || Array.isArray(b.environments))
      errors.push('environments is an object with one environment per name')
    else
      for (const [name, raw] of Object.entries(b.environments as Record<string, unknown>)) {
        const a = (raw ?? {}) as Record<string, unknown>
        if (!/^[a-z][a-z0-9-]*$/.test(name)) errors.push(`environments.${name}: lowercase name, like ci`)
        if (a.warning !== undefined && typeof a.warning !== 'boolean')
          errors.push(`environments.${name}.warning is true or false`)
        errors.push(...measureProblems(a.measures, `environments.${name}.measures`, false))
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
    if (!isPositive(m.reference)) errors.push(`${where}.${id}.reference must be a positive number`)
    if (!(typeof m.slack === 'number' && m.slack >= 0 && m.slack <= 1))
      errors.push(`${where}.${id}.slack is a fraction from 0 to 1`)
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
  const a = ratchet.environments?.[environment]
  if (!a)
    throw new Error(
      `environment ${environment} is not in ${DEFAULT_PERFORMANCE}; the ones that exist: ${Object.keys(ratchet.environments ?? {}).join(', ') || 'none'}`,
    )
  return { catraca: { ...ratchet, measures: { ...ratchet.measures, ...a.measures } }, aviso: !!a.warning }
}

export function lowerInEnvironment(
  ratchet: PerformanceRatchet,
  environment: string | undefined,
  measures: Partial<Measures>,
): PerformanceRatchet {
  const a = environment ? ratchet.environments?.[environment] : undefined
  if (!environment || !a) return lowerPerformance(ratchet, measures)
  const own = Object.keys(a.measures) as PerformanceMetric[]
  const lowerHere = Object.fromEntries(own.flatMap((m) => (m in measures ? [[m, measures[m]]] : [])))
  const rest = Object.fromEntries(
    Object.entries(measures).filter(([m]) => !own.includes(m as PerformanceMetric)),
  )
  const effective = environmentRatchet(ratchet, environment).catraca
  const descent = lowerPerformance(effective, lowerHere)
  const fresh = Object.fromEntries(own.map((m) => [m, descent.measures[m]]))
  const root = lowerPerformance(ratchet, rest)
  return { ...root, environments: { ...ratchet.environments, [environment]: { ...a, measures: fresh } } }
}

export const measureLimit = (r: PerformanceReference) => r.reference * (1 + r.slack)

export function comparePerformance(
  ratchet: PerformanceRatchet,
  measures: Partial<Measures>,
): PerformanceComparison[] {
  return PERFORMANCE_MEASURES.flatMap((measure) => {
    const measured = measures[measure]
    if (measured === undefined || !Number.isFinite(measured)) return []
    const r = ratchet.measures[measure]
    const limit = measureLimit(r)
    return [
      {
        medida: measure,
        referencia: r.reference,
        medido: measured,
        limite: limit,
        piorou: measured > limit,
        melhorou: measured < r.reference,
      },
    ]
  })
}

export function lowerPerformance(
  ratchet: PerformanceRatchet,
  measures: Partial<Measures>,
): PerformanceRatchet {
  const fresh = { ...ratchet.measures }
  for (const c of comparePerformance(ratchet, measures))
    if (c.melhorou) fresh[c.medida] = { ...fresh[c.medida], reference: round(c.medida, c.medido) }
  return { ...ratchet, measures: fresh }
}

export const round = (measure: PerformanceMetric, value: number) =>
  measure.endsWith('-ms') ? Math.round(value * 100) / 100 : Math.round(value)
