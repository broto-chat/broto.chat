import type { ToolDefinition, Turn } from './history'

export const SEARCH_TOOLS = 'buscar_ferramentas'

export const DEFAULT_LIMIT = 60

export const DEFAULT_CHARACTERS_LIMIT = 100_000

export const USE_TOOL = 'usar_ferramenta'

const MAX_SCHEMA = 1500

export const MAX_QUERY = 500
export const MAX_TERMS = 20

interface Item {
  nome: string
  grupo: string
  descricao: string
  parametros: Record<string, unknown>
}

export function split<T extends Item>(
  kit: T[],
  limit = DEFAULT_LIMIT,
  charactersLimit = DEFAULT_CHARACTERS_LIMIT,
): { carregadas: T[]; adiadas: T[] } {
  if (limit <= 0) return { carregadas: kit, adiadas: [] }
  if (kit.length <= limit && listSize(kit) <= charactersLimit) return { carregadas: kit, adiadas: [] }
  const loaded: T[] = []
  const postponed: T[] = []
  for (const f of kit) (f.grupo.startsWith('app:') ? postponed : loaded).push(f)
  return { carregadas: loaded, adiadas: postponed }
}

export const searchDefinition = (total: number): ToolDefinition => ({
  nome: SEARCH_TOOLS,
  descricao: `Finds tools from connected apps that are not in your list (${total} available). Describe what you want to do, with words from the app or the action (e.g. "open issue on GitHub"). The ones found stay unlocked for the rest of the task.`,
  parametros: {
    type: 'object',
    properties: {
      consulta: { type: 'string', description: 'what you want to do, in a few words' },
      limite: { type: 'number', description: 'how many to return (default 5, at most 20)' },
    },
    required: ['consulta'],
  },
})

export function indexText(lines: string[]): string {
  if (!lines.length) return ''
  return [
    '## Apps conectados',
    `The tools of these apps are not in your list: find them with ${SEARCH_TOOLS}, describing what you want to do. Before saying you cannot use one of them, search.`,
    ...lines,
  ].join('\n')
}

export const definitionUse = (): ToolDefinition => ({
  nome: USE_TOOL,
  descricao: `Calls an app tool found by ${SEARCH_TOOLS}. Pass the exact name the search returned and the arguments in its schema.`,
  parametros: {
    type: 'object',
    properties: {
      nome: { type: 'string', description: 'o nome exato da ferramenta, como a busca devolveu' },
      argumentos: { type: 'object', description: 'os argumentos, no esquema que a busca mostrou' },
    },
    required: ['nome'],
  },
})

const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

function nameOrTextWords(s: string): string[] {
  return normalize(s.replace(/([a-z])([A-Z])/g, '$1 $2'))
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 1)
}

function prefixOrSameRadical(a: string, b: string) {
  if (a.length < 3 || b.length < 3) return false
  if (a.startsWith(b) || b.startsWith(a)) return true
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return i >= 5
}

function parametersText(p: Record<string, unknown>): string {
  const props = (p.properties ?? {}) as Record<string, { description?: unknown }>
  return Object.entries(props)
    .map(([k, v]) => `${k} ${typeof v?.description === 'string' ? v.description : ''}`)
    .join(' ')
}

export function search<T extends Item>(query: string, catalog: T[], max = 5): T[] {
  const terms = [...new Set(nameOrTextWords(query.slice(0, MAX_QUERY)))].slice(0, MAX_TERMS)
  if (!terms.length || !catalog.length) return []
  const docs = catalog.map((f) => {
    const name = nameOrTextWords(f.nome)
    const toks = [
      ...name,
      ...name,
      ...name,
      ...nameOrTextWords(f.descricao),
      ...nameOrTextWords(parametersText(f.parametros)),
    ]
    const tf = new Map<string, number>()
    for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1)
    return { f, tf, tam: toks.length }
  })
  const media = docs.reduce((s, d) => s + d.tam, 0) / docs.length
  const n = docs.length
  const k1 = 1.2
  const b = 0.75
  const idf = new Map(
    terms.map((t) => {
      const df = docs.filter(
        (d) => d.tf.has(t) || [...d.tf.keys()].some((k) => prefixOrSameRadical(t, k)),
      ).length
      return [t, Math.log(1 + (n - df + 0.5) / (df + 0.5))]
    }),
  )
  const points = docs.map((d) => {
    let s = 0
    for (const t of terms) {
      let freq = d.tf.get(t) ?? 0
      if (!freq) for (const [k, v] of d.tf) if (prefixOrSameRadical(t, k)) freq += v / 2
      if (!freq) continue
      s += (idf.get(t) ?? 0) * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + (b * d.tam) / media)))
    }
    return { f: d.f, s }
  })
  return points
    .filter((p) => p.s > 0)
    .sort((a, z) => z.s - a.s)
    .slice(0, Math.max(1, Math.min(20, Math.floor(max) || 5)))
    .map((p) => p.f)
}

export function searchRecord(
  query: string,
  found: Pick<Item, 'nome' | 'grupo'>[],
  appOf: (group: string) => string,
): { consulta: string; liberadas: { nome: string; app: string }[] } {
  return {
    consulta: query.slice(0, MAX_QUERY),
    liberadas: found.map((f) => ({ nome: f.nome, app: appOf(f.grupo) })),
  }
}

export function searchText(
  found: Item[],
  o: { porDespachante?: boolean; usoDoApp?: (group: string) => string | undefined } = {},
): string {
  if (!found.length) return 'No tool found. Try other words (the app name or the action).'
  if (!o.porDespachante)
    return `Unlocked ${found.length} tool(s); you can call them now:\n${found
      .map((f) => `- ${f.nome}: ${f.descricao.slice(0, 200)}`)
      .join('\n')}`
  const groups = [...new Set(found.map((f) => f.grupo))]
  const usages = groups.flatMap((g) => {
    const usage = o.usoDoApp?.(g)
    return usage ? [`Como usar: ${usage}`] : []
  })
  const lines = found.map(
    (f) =>
      `- ${f.nome}: ${f.descricao.slice(0, 300)}\n  esquema: ${JSON.stringify(f.parametros).slice(0, MAX_SCHEMA)}`,
  )
  return [
    `Achei ${found.length} ferramenta(s). Chame com ${USE_TOOL}, passando o nome e os argumentos:`,
    ...lines,
    ...usages,
  ].join('\n')
}

export function releasedOf(history: Turn[]): Set<string> {
  const s = new Set<string>()
  for (const t of history)
    if (t.papel === 'ferramenta')
      for (const r of t.resultados) if (r.nome === SEARCH_TOOLS) for (const n of r.referencias ?? []) s.add(n)
  return s
}

export function withoutOrphanReferences(history: Turn[], names: Set<string>): Turn[] {
  let changed = false
  const output = history.map((t) => {
    if (t.papel !== 'ferramenta' || !t.resultados.some((r) => r.referencias?.some((n) => !names.has(n))))
      return t
    changed = true
    return {
      ...t,
      resultados: t.resultados.map((r) => {
        if (!r.referencias?.some((n) => !names.has(n))) return r
        const { referencias, ...resto } = r
        const stay = referencias.filter((n) => names.has(n))
        return stay.length ? { ...resto, referencias: stay } : resto
      }),
    }
  })
  return changed ? output : history
}

export const listSize = (list: Pick<ToolDefinition, 'nome' | 'descricao' | 'parametros'>[]) =>
  list.reduce((s, f) => s + f.nome.length + f.descricao.length + JSON.stringify(f.parametros).length, 0)
