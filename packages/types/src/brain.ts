import { translate } from './i18n'
import type { Id } from './id'
import { withTexts } from './lazyTexts'
import type { WikiPage } from './memory'

export interface ModelSection {
  titulo: string
  dica: string
}

export type Writing = 'livre' | 'revisao' | 'pessoas'

export interface NoteType {
  id: string
  nome: string
  descricao: string
  icone: string
  cor: string
  secoes: ModelSection[]
  escrita: Writing
  revisarDias: number | null
  modelo: string
}

export interface BrainRules {
  tipos: NoteType[]
  modelos: string[]
  nuncaGuardar: string[]
  lerAntes: boolean
  escreverDepois: boolean
  orcamento: number
}

const section = (key: string): ModelSection => withTexts({}, { titulo: `${key}.title`, dica: `${key}.hint` })

type RawType = Omit<NoteType, 'nome' | 'descricao'>

const withNames = (t: RawType): NoteType =>
  withTexts(t, { nome: `brain.${t.id}.name`, descricao: `brain.${t.id}.description` })

const GENERAL_TYPES: NoteType[] = (
  [
    {
      id: 'empresa',
      icone: 'grade',
      cor: 'ouro',
      secoes: [section('brain.empresa.s1'), section('brain.empresa.s2'), section('brain.empresa.s3')],
      escrita: 'pessoas',
      revisarDias: 180,
      modelo: 'geral',
    },
    {
      id: 'processo',
      icone: 'tarefas',
      cor: 'bleu',
      secoes: [
        section('brain.processo.s1'),
        section('brain.processo.s2'),
        section('brain.processo.s3'),
        section('brain.processo.s4'),
      ],
      escrita: 'revisao',
      revisarDias: 120,
      modelo: 'geral',
    },
    {
      id: 'regra',
      icone: 'regras',
      cor: 'rose',
      secoes: [
        section('brain.regra.s1'),
        section('brain.regra.s2'),
        section('brain.regra.s3'),
        section('brain.regra.s4'),
      ],
      escrita: 'revisao',
      revisarDias: 180,
      modelo: 'geral',
    },
    {
      id: 'decisao',
      icone: 'bandeira',
      cor: 'violet',
      secoes: [
        section('brain.decisao.s1'),
        section('brain.decisao.s2'),
        section('brain.decisao.s3'),
        section('brain.decisao.s4'),
      ],
      escrita: 'revisao',
      revisarDias: null,
      modelo: 'geral',
    },
    {
      id: 'cliente',
      icone: 'pessoas',
      cor: 'turquoise',
      secoes: [section('brain.cliente.s1'), section('brain.cliente.s2'), section('brain.cliente.s3')],
      escrita: 'revisao',
      revisarDias: 90,
      modelo: 'geral',
    },
    {
      id: 'licao',
      icone: 'aviso',
      cor: 'orange',
      secoes: [section('brain.licao.s1'), section('brain.licao.s2'), section('brain.licao.s3')],
      escrita: 'livre',
      revisarDias: null,
      modelo: 'geral',
    },
    {
      id: 'glossario',
      icone: 'wiki',
      cor: 'vert',
      secoes: [section('brain.glossario.s1'), section('brain.glossario.s2')],
      escrita: 'livre',
      revisarDias: null,
      modelo: 'geral',
    },
  ] satisfies RawType[]
).map(withNames)

const DEV_TYPES: NoteType[] = (
  [
    {
      id: 'arquitetura',
      icone: 'pilha',
      cor: 'bleu',
      secoes: [
        section('brain.arquitetura.s1'),
        section('brain.arquitetura.s2'),
        section('brain.arquitetura.s3'),
      ],
      escrita: 'revisao',
      revisarDias: 120,
      modelo: 'desenvolvimento',
    },
    {
      id: 'dominio',
      icone: 'grade',
      cor: 'violet',
      secoes: [
        section('brain.dominio.s1'),
        section('brain.dominio.s2'),
        section('brain.dominio.s3'),
        section('brain.dominio.s4'),
        section('brain.dominio.s5'),
      ],
      escrita: 'revisao',
      revisarDias: 120,
      modelo: 'desenvolvimento',
    },
    {
      id: 'integracao',
      icone: 'tomada',
      cor: 'turquoise',
      secoes: [
        section('brain.integracao.s1'),
        section('brain.integracao.s2'),
        section('brain.integracao.s3'),
        section('brain.integracao.s4'),
      ],
      escrita: 'revisao',
      revisarDias: 120,
      modelo: 'desenvolvimento',
    },
    {
      id: 'ambiente',
      icone: 'ajustes',
      cor: 'ambre',
      secoes: [section('brain.ambiente.s1'), section('brain.ambiente.s2'), section('brain.ambiente.s3')],
      escrita: 'revisao',
      revisarDias: 90,
      modelo: 'desenvolvimento',
    },
    {
      id: 'padrao',
      icone: 'regras',
      cor: 'vert',
      secoes: [section('brain.padrao.s1'), section('brain.padrao.s2'), section('brain.padrao.s3')],
      escrita: 'revisao',
      revisarDias: 180,
      modelo: 'desenvolvimento',
    },
    {
      id: 'adr',
      icone: 'bandeira',
      cor: 'violet',
      secoes: [
        section('brain.adr.s1'),
        section('brain.adr.s2'),
        section('brain.adr.s3'),
        section('brain.adr.s4'),
      ],
      escrita: 'revisao',
      revisarDias: null,
      modelo: 'desenvolvimento',
    },
    {
      id: 'bug',
      icone: 'aviso',
      cor: 'rose',
      secoes: [
        section('brain.bug.s1'),
        section('brain.bug.s2'),
        section('brain.bug.s3'),
        section('brain.bug.s4'),
      ],
      escrita: 'livre',
      revisarDias: null,
      modelo: 'desenvolvimento',
    },
    {
      id: 'divida',
      icone: 'pilha',
      cor: 'orange',
      secoes: [
        section('brain.divida.s1'),
        section('brain.divida.s2'),
        section('brain.divida.s3'),
        section('brain.divida.s4'),
      ],
      escrita: 'livre',
      revisarDias: 90,
      modelo: 'desenvolvimento',
    },
    {
      id: 'runbook',
      icone: 'terminal',
      cor: 'ambre',
      secoes: [
        section('brain.runbook.s1'),
        section('brain.runbook.s2'),
        section('brain.runbook.s3'),
        section('brain.runbook.s4'),
      ],
      escrita: 'revisao',
      revisarDias: 90,
      modelo: 'desenvolvimento',
    },
  ] satisfies RawType[]
).map(withNames)

export const BRAIN_MODELS: Record<string, { nome: string; descricao: string; tipos: NoteType[] }> = {
  geral: withTexts(
    { tipos: GENERAL_TYPES },
    { nome: 'brain.model.geral.name', descricao: 'brain.model.geral.description' },
  ),
  desenvolvimento: withTexts(
    { tipos: DEV_TYPES },
    { nome: 'brain.model.desenvolvimento.name', descricao: 'brain.model.desenvolvimento.description' },
  ),
}

export const DEFAULT_BRAIN_RULES: BrainRules = {
  tipos: GENERAL_TYPES,
  modelos: ['geral'],
  nuncaGuardar: [],
  lerAntes: true,
  escreverDepois: true,
  orcamento: 6000,
}

export const LOOSE_TYPE: NoteType = withTexts(
  {
    id: 'nota',
    icone: 'wiki',
    cor: 'ouro',
    secoes: [],
    escrita: 'revisao',
    revisarDias: null,
    modelo: 'proprio',
  },
  { nome: 'brain.loose.name', descricao: 'brain.loose.description' },
)

export const typeOf = (rules: BrainRules, id: string) => rules.tipos.find((t) => t.id === id) ?? LOOSE_TYPE

export function applyModel(rules: BrainRules, model: string): BrainRules {
  const m = BRAIN_MODELS[model]
  if (!m) return rules
  const fresh = m.tipos.filter((t) => !rules.tipos.some((x) => x.id === t.id))
  return { ...rules, tipos: [...rules.tipos, ...fresh], modelos: [...new Set([...rules.modelos, model])] }
}

export const modelBody = (t: NoteType) => t.secoes.map((x) => `## ${x.titulo}\n\n`).join('')

const SENSITIVE_PATTERNS: [RegExp, string][] = [
  [/\b(sk|pk|rk)[-_](live|test|proj|ant)?[-_]?[A-Za-z0-9]{16,}/, 'looks like an API key'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/, 'looks like a GitHub token'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'looks like an AWS key'],
  [/\bxox[abpr]-[A-Za-z0-9-]{10,}/, 'looks like a Slack token'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'contains a private key'],
  [/\b(senha|password|passwd|secret)\s*[:=]\s*\S{4,}/i, 'contains a written password'],
  [/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/, 'contains a CPF'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'looks like an access token (JWT)'],
]

const luhn = (n: string) => {
  let sum = 0
  for (let i = 0; i < n.length; i++) {
    let d = Number(n[n.length - 1 - i])
    if (i % 2) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return sum % 10 === 0
}

export function checkSensitive(text: string, forbidden: string[] = []): string[] {
  const reasons = SENSITIVE_PATTERNS.filter(([r]) => r.test(text)).map(([, m]) => m)
  for (const m of text.matchAll(/\b(?:\d[ -]?){13,19}\b/g)) {
    const n = m[0].replace(/\D/g, '')
    if (n.length >= 13 && luhn(n)) {
      reasons.push('looks like a card number')
      break
    }
  }
  const low = text.toLowerCase()
  for (const p of forbidden) {
    const t = p.trim().toLowerCase()
    if (t && low.includes(t)) reasons.push(`mentions "${p.trim()}", which the team does not keep here`)
  }
  return [...new Set(reasons)]
}

export interface NoteSection {
  titulo: string
  texto: string
}

const headingOf = (line: string): string | undefined => {
  if (!line.startsWith('##') || !/^\s/.test(line.slice(2, 3))) return undefined
  const title = line.slice(2).trim()
  return title === '' ? undefined : title
}

export function sectionsOf(body: string): NoteSection[] {
  const out: NoteSection[] = []
  let current: NoteSection = { titulo: translate('brain.opening'), texto: '' }
  let opening = true
  for (const line of body.split('\n')) {
    const title = headingOf(line)
    if (title !== undefined) {
      if (current.texto.trim() || !opening) out.push(current)
      current = { titulo: title, texto: '' }
      opening = false
    } else current.texto += `${line}\n`
  }
  if (current.texto.trim() || !opening) out.push(current)
  return out.map((x) => ({ ...x, texto: x.texto.trim() }))
}

const withoutAccent = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export const findSection = (body: string, name: string) =>
  sectionsOf(body).find((x) => withoutAccent(x.titulo).includes(withoutAccent(name.trim())))

export function completeSections(body: string, t: NoteType): string {
  const has = sectionsOf(body).map((x) => withoutAccent(x.titulo))
  const miss = t.secoes.filter((x) => !has.includes(withoutAccent(x.titulo)))
  if (!miss.length) return body
  return `${body.trimEnd()}\n\n${miss.map((x) => `## ${x.titulo}\n\n`).join('')}`.trimStart()
}

export function linksOf(body: string): string[] {
  const out = new Set<string>()
  for (const m of body.matchAll(/\[\[([^[\]|#]+)(?:[#|][^[\]]*)?\]\]/g)) {
    const target = m[1]?.trim().split('/').pop()
    if (target) out.add(withoutAccent(target).replace(/\s+/g, '-'))
  }
  return [...out]
}

export function cutInBudget(text: string, budget: number): { texto: string; cortou: boolean } {
  if (text.length <= budget) return { texto: text, cortou: false }
  const piece = text.slice(0, budget)
  const end = piece.lastIndexOf('\n\n')
  return { texto: (end > budget * 0.6 ? piece.slice(0, end) : piece).trimEnd(), cortou: true }
}

export const tokensOf = (text: string) => Math.ceil(text.length / 4)

const terms = (query: string) =>
  withoutAccent(query)
    .split(/[^a-z0-9]+/)
    .filter((x) => x.length > 1)

export function scoreNote(n: Pick<WikiPage, 'titulo' | 'resumo' | 'tags' | 'corpo'>, query: string): number {
  const ts = terms(query)
  if (!ts.length) return 0
  const fields: [string, number][] = [
    [withoutAccent(n.titulo), 5],
    [withoutAccent(n.resumo), 3],
    [withoutAccent(n.tags.join(' ')), 3],
    [withoutAccent(n.corpo), 1],
  ]
  let total = 0
  let findings = 0
  for (const t of ts) {
    let ofThis = 0
    for (const [c, weight] of fields) {
      const times = c.split(t).length - 1
      if (times) ofThis += weight * Math.min(3, times)
    }
    if (ofThis) findings++
    total += ofThis
  }
  return findings ? total * (findings / ts.length) : 0
}

export function snippetOf(body: string, query: string, width = 160): string {
  const plan = body.replace(/\s+/g, ' ')
  const base = withoutAccent(plan)
  for (const t of terms(query)) {
    const i = base.indexOf(t)
    if (i >= 0) {
      const ofOf = Math.max(0, i - width / 3)
      return `${ofOf > 0 ? '…' : ''}${plan.slice(ofOf, ofOf + width).trim()}…`
    }
  }
  return ''
}

export interface BrainHealth {
  quebrados: { notaId: Id; titulo: string; alvo: string }[]
  semResumo: Id[]
  vencidas: Id[]
  orfas: Id[]
  sugeridas: Id[]
  propostas: Id[]
  vazias: Id[]
  total: number
}

export function healthOf(notes: WikiPage[], rules: BrainRules, now = Date.now()): BrainHealth {
  const active = notes.filter((n) => n.estado !== 'archived')
  const slugs = new Set(active.map((n) => n.slug))
  const inputs = new Map<string, number>()
  const broken: BrainHealth['quebrados'] = []
  for (const n of active) {
    for (const target of linksOf(n.corpo)) {
      if (!slugs.has(target)) broken.push({ notaId: n.id, titulo: n.titulo, alvo: target })
      else inputs.set(target, (inputs.get(target) ?? 0) + 1)
    }
  }
  const expire = (n: WikiPage) => {
    const days = typeOf(rules, n.tipo).revisarDias
    return days !== null && n.estado === 'active' && now - n.revisadaEm > days * 86_400_000
  }
  return {
    quebrados: broken,
    semResumo: active.filter((n) => n.estado === 'active' && !n.resumo.trim()).map((n) => n.id),
    vencidas: active.filter(expire).map((n) => n.id),
    orfas: active
      .filter((n) => n.estado === 'active' && !n.fixada && !inputs.get(n.slug) && !linksOf(n.corpo).length)
      .map((n) => n.id),
    sugeridas: active.filter((n) => n.estado === 'suggested').map((n) => n.id),
    propostas: active.filter((n) => n.proposta).map((n) => n.id),
    vazias: active
      .filter((n) => n.estado === 'active' && sectionsOf(n.corpo).every((x) => !x.texto))
      .map((n) => n.id),
    total: active.length,
  }
}

const yamlStr = (v: string) => (/^[\w\- .À-ú]*$/.test(v) && v.trim() === v ? v : JSON.stringify(v))

export function forMarkdown(n: WikiPage, rules: BrainRules): { caminho: string; conteudo: string } {
  const t = typeOf(rules, n.tipo)
  const day = (x: number) => new Date(x).toISOString().slice(0, 10)
  const fm = [
    '---',
    `title: ${yamlStr(n.titulo)}`,
    `type: ${n.tipo}`,
    `status: ${n.estado === 'active' ? 'active' : n.estado === 'suggested' ? 'draft' : 'deprecated'}`,
    `summary: ${yamlStr(n.resumo)}`,
    `tags: [${n.tags.map(yamlStr).join(', ')}]`,
    `created: ${day(n.criadoEm)}`,
    `updated: ${day(n.atualizadoEm)}`,
    `reviewed: ${day(n.revisadaEm)}`,
    ...(n.sempre ? ['always: true'] : []),
    '---',
    '',
  ].join('\n')
  return {
    caminho: `${withoutAccent(t.id).replace(/[^a-z0-9]+/g, '-')}/${n.slug}.md`,
    conteudo: `${fm}# ${n.titulo}\n\n${n.corpo}\n`,
  }
}

export interface ImportedNote {
  slug: string
  titulo: string
  tipo: string
  resumo: string
  tags: string[]
  corpo: string
  sempre: boolean
}

export function ofMarkdown(path: string, text: string, rules: BrainRules): ImportedNote {
  let body = text.replace(/\r\n/g, '\n')
  const fm: Record<string, string> = {}
  const m = body.match(/^---\n([\s\S]*?)\n---\n?/)
  if (m) {
    for (const line of (m[1] ?? '').split('\n')) {
      const kv = line.match(/^([\w-]+):\s*(.*)$/)
      if (kv?.[1]) fm[kv[1]] = (kv[2] ?? '').trim()
    }
    body = body.slice(m[0].length)
  }
  const take = (v = '') => v.replace(/^["']|["']$/g, '')
  const h1 = body.match(/^#\s+(.+)\n+/)
  const file = path.split('/').pop()?.replace(/\.md$/i, '') ?? 'nota'
  const title = take(fm.title) || h1?.[1]?.trim() || file
  if (h1 && h1[1]?.trim() === title) body = body.slice(h1[0].length)
  const folder = withoutAccent(path.split('/').slice(-2, -1)[0] ?? '')
  const type =
    rules.tipos.find((t) => t.id === take(fm.type))?.id ??
    rules.tipos.find(
      (t) => folder && (folder.includes(t.id) || folder.includes(withoutAccent(t.nome).split(' ')[0] ?? '_')),
    )?.id ??
    'nota'
  const tags = (fm.tags ?? '')
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((x) => take(x.trim()))
    .filter(Boolean)
  return {
    slug:
      withoutAccent(file)
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'nota',
    titulo: title,
    tipo: type,
    resumo: take(fm.summary ?? fm.description ?? ''),
    tags,
    corpo: body.trim(),
    sempre: take(fm.always) === 'true',
  }
}

export const ALWAYS_LIMIT = 16_000

export function alwaysRules(
  notes: WikiPage[],
  departmentId?: Id | null,
  limit = ALWAYS_LIMIT,
): { entram: WikiPage[]; cortadas: WikiPage[] } {
  const valid = notes
    .filter((n) => n.sempre && n.estado === 'active')
    .filter((n) => departmentId === undefined || !n.setorId || n.setorId === departmentId)
    .sort((a, b) => Number(Boolean(a.setorId)) - Number(Boolean(b.setorId)) || a.criadoEm - b.criadoEm)
  const enter: WikiPage[] = []
  const cut: WikiPage[] = []
  let used = 0
  for (const n of valid) {
    const cost = n.titulo.length + n.corpo.length
    if (!cut.length && used + cost <= limit) {
      enter.push(n)
      used += cost
    } else cut.push(n)
  }
  return { entram: enter, cortadas: cut }
}

export type NoteChange = Partial<
  Pick<
    WikiPage,
    'titulo' | 'corpo' | 'slug' | 'fixada' | 'sempre' | 'tipo' | 'resumo' | 'tags' | 'setorId'
  > & {
    estado: 'active' | 'archived'
  }
>
