import { BROTO_COLORS, BROTO_EXPRESSIONS, BROTO_HATS } from './appearance'
import { type PackageAccesses, packageAccesses } from './claudeCodeSubagent'
import { validate } from './cron'
import { translate } from './i18n'
import { withTexts } from './lazyTexts'
import { englishValue } from './renamedValues'
import { redact } from './safeLog'
import type { SkillAttachment } from './skillAttachments'
import type { SkillRequests } from './skillSignals'

export const TEAM_FORMAT = 'broto.time'

export interface PackageAgent {
  chave: string
  nome: string
  funcao: string
  instrucoes: string
  cor?: string | null
  expressao?: string | null
  chapeu?: string | null
  principal?: boolean
  habilidades: string[]
  acessos?: PackageAccesses
  modelo?: string | null
}

export interface PackageSkill {
  chave: string
  markdown: string
  anexos?: SkillAttachment[]
}

export interface PackageChannel {
  chave: string
  nome: string
  descricao: string
  agentes: { chave: string; sempre: boolean }[]
}

export interface PackageRoutine {
  chave: string
  nome: string
  agente: string
  instrucao: string
  canal: string | null
  quando: string
  em?: string | null
  fuso?: string | null
  ativa: boolean
}

export interface PackageMemory {
  chave: string
  agente: string | null
  titulo?: string | null
  texto: string
  sempre?: boolean
}

export interface OutsideItem {
  tipo: string
  rotulo: string
  motivo: string
}

export interface GithubFailure {
  caminho: string
  motivo: string
}

export interface GithubClaudeCode {
  pacote: TeamPackage
  falhas: GithubFailure[]
  cortadas: number
  comAppDoGithub: boolean
  cota: boolean
  lidos: number
}

export interface GithubSkillsPreview {
  fonte: string
  sha: string
  cortadas: number
  comAppDoGithub: boolean
  falhas: GithubFailure[]
  skills: PreviewedSkill[]
}

export interface SkillReview extends SkillRequests {
  arquivos: SkillAttachment[]
}

export interface SkillToActivate extends SkillReview {
  lida: string
}

export interface PreviewedSkill extends SkillReview {
  caminho: string
  nome: string
  titulo: string
  descricao: string
  existe: boolean
}

export interface GithubSkillChoice {
  caminho: string
  anexos: string[]
}

export interface TeamPackage {
  formato: typeof TEAM_FORMAT
  versao: 1
  origem: { app: string; ref: string; nome: string }
  agentes: PackageAgent[]
  habilidades: PackageSkill[]
  canais: PackageChannel[]
  rotinas: PackageRoutine[]
  memorias: PackageMemory[]
  deFora: OutsideItem[]
}

export const PACKAGE_LIMITS = {
  agentes: 200,
  habilidades: 300,
  canais: 300,
  rotinas: 1000,
  memorias: 5000,
  instrucoes: 40_000,
  instrucaoRotina: 10_000,
  memoria: 8000,
}

export type PackageReading =
  { ok: true; pacote: TeamPackage; de: 'broto' | 'bundle' } | { ok: false; erro: string }

const obj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const txt = (v: unknown, max = 100_000) => (typeof v === 'string' ? v : '').slice(0, max)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

export function readPackage(raw: unknown): PackageReading {
  if (!obj(raw)) return { ok: false, erro: translate('teamExport.error.notTeam') }
  if (raw.formato === TEAM_FORMAT) {
    if (raw.versao !== 1) return { ok: false, erro: translate('teamExport.error.newerVersion') }
    return { ok: true, pacote: normalizeBrotoFile(raw), de: 'broto' }
  }
  if (typeof raw.format === 'string' && /^[a-z0-9]+\.bundle$/.test(raw.format)) {
    if (raw.version !== 1) return { ok: false, erro: translate('teamExport.error.unsupportedVersion') }
    if (!Array.isArray(raw.agents)) return { ok: false, erro: translate('teamExport.error.noAgents') }
    return { ok: true, pacote: ofBundle(raw), de: 'bundle' }
  }
  return { ok: false, erro: translate('teamExport.error.notTeam') }
}

function normalizeBrotoFile(b: Record<string, unknown>): TeamPackage {
  const o = obj(b.origem) ? b.origem : {}
  return {
    formato: TEAM_FORMAT,
    versao: 1,
    origem: { app: txt(o.app, 40) || 'broto', ref: txt(o.ref, 500), nome: txt(o.nome, 200) },
    agentes: list(b.agentes)
      .filter(obj)
      .map((a) => ({
        chave: txt(a.chave, 200),
        nome: txt(a.nome, 200),
        funcao: txt(a.funcao, 500),
        instrucoes: txt(a.instrucoes, 1_000_000),
        cor: txt(a.cor, 40) || null,
        expressao: txt(a.expressao, 40) || null,
        chapeu: txt(a.chapeu, 40) || null,
        principal: a.principal === true,
        habilidades: list(a.habilidades).map((h) => txt(h, 200)),
        ...(obj(a.acessos) ? { acessos: packageAccesses(a.acessos) } : {}),
        ...(typeof a.modelo === 'string' && a.modelo.trim() ? { modelo: txt(a.modelo, 100) } : {}),
      })),
    habilidades: list(b.habilidades)
      .filter(obj)
      .map((h) => ({
        chave: txt(h.chave, 200),
        markdown: txt(h.markdown, 1_000_000),
        ...(Array.isArray(h.anexos)
          ? {
              anexos: list(h.anexos)
                .filter(obj)
                .map((x) => ({ caminho: txt(x.caminho, 300), conteudo: txt(x.conteudo, 200_000) })),
            }
          : {}),
      })),
    canais: list(b.canais)
      .filter(obj)
      .map((c) => ({
        chave: txt(c.chave, 200),
        nome: txt(c.nome, 200),
        descricao: txt(c.descricao, 10_000),
        agentes: list(c.agentes)
          .filter(obj)
          .map((x) => ({ chave: txt(x.chave, 200), sempre: x.sempre === true })),
      })),
    rotinas: list(b.rotinas)
      .filter(obj)
      .map((r) => ({
        chave: txt(r.chave, 200),
        nome: txt(r.nome, 500),
        agente: txt(r.agente, 200),
        instrucao: txt(r.instrucao, 100_000),
        canal: typeof r.canal === 'string' ? r.canal : null,
        quando: englishValue('routines.schedule', txt(r.quando, 200)) as string,
        em: typeof r.em === 'string' ? r.em : null,
        fuso: typeof r.fuso === 'string' ? r.fuso : null,
        ativa: r.ativa === true,
      })),
    memorias: list(b.memorias)
      .filter(obj)
      .map((m) => ({
        chave: txt(m.chave, 200),
        agente: typeof m.agente === 'string' ? m.agente : null,
        titulo: txt(m.titulo, 300) || null,
        texto: txt(m.texto, 100_000),
        ...(m.sempre === true && m.agente == null ? { sempre: true } : {}),
      })),
    deFora: list(b.deFora)
      .filter(obj)
      .map((d) => ({ tipo: txt(d.tipo, 40), rotulo: txt(d.rotulo, 500), motivo: txt(d.motivo, 200) })),
  }
}

const BUNDLE_COLORS: Record<string, (typeof BROTO_COLORS)[number]> = {
  sky: 'bleu',
  blue: 'bleu',
  indigo: 'encre',
  violet: 'violet',
  purple: 'violet',
  rose: 'rose',
  pink: 'rose',
  teal: 'turquoise',
  cyan: 'turquoise',
  green: 'vert',
  emerald: 'vert',
  lime: 'vert',
  amber: 'ambre',
  yellow: 'ouro',
  orange: 'orange',
  red: 'rouge',
  brown: 'brun',
  stone: 'brun',
  gray: 'gris',
  slate: 'gris',
}
const BUNDLE_EXPRESSIONS: Record<string, (typeof BROTO_EXPRESSIONS)[number]> = {
  round: 'neutre',
  wide: 'surpris',
  happy: 'heureux',
  dots: 'curieux',
  sleepy: 'somnolent',
  wink: 'hilare',
  focused: 'attentif',
  calm: 'blase',
}

const DAYS: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 }

const WHAT_TO_DO: Record<string, string> = {
  connection: 'teamExport.todo.connectApps',
  app: 'teamExport.todo.connectApps',
  secret: 'teamExport.todo.vault',
  model: 'teamExport.todo.model',
  computer: 'teamExport.todo.machines',
  file: 'teamExport.todo.file',
  path: 'teamExport.todo.file',
  webhook: 'teamExport.todo.webhook',
}

const BY_THAT_STAYED: Record<string, string> = {
  event_trigger: 'teamExport.left.eventTrigger',
  mail_trigger: 'teamExport.left.mailTrigger',
  other_target: 'teamExport.left.otherTarget',
}

export const outsideReasonText = (reason: string) =>
  reason.startsWith('teamExport.') ? translate(reason) : reason

export function ruleForCron(r: Record<string, unknown>): string | null {
  const freq = r.freq
  const interval = typeof r.interval === 'number' && r.interval > 1 ? r.interval : 1
  const hours = [...(Array.isArray(r.times) ? r.times : []), ...(typeof r.time === 'string' ? [r.time] : [])]
    .filter((h): h is string => typeof h === 'string' && /^\d{1,2}:\d{2}$/.test(h))
    .map((h) => h.split(':').map(Number) as [number, number])
  const minutes = [...new Set(hours.map(([, m]) => m))]
  if (minutes.length > 1) return null
  const min = String(minutes[0] ?? 0)
  const hrs = hours.length ? [...new Set(hours.map(([h]) => h))].sort((a, b) => a - b).join(',') : '9'
  const days = (Array.isArray(r.byWeekday) ? r.byWeekday : [])
    .map((d) => (typeof d === 'string' ? DAYS[d.slice(-2).toUpperCase()] : undefined))
    .filter((d): d is number => d !== undefined)
  const week = days.length ? [...new Set(days)].sort((a, b) => a - b).join(',') : '*'
  const monthDays = (Array.isArray(r.byMonthDay) ? r.byMonthDay : []).filter(
    (d): d is number => typeof d === 'number' && d >= 1 && d <= 31,
  )
  const months = (Array.isArray(r.byMonth) ? r.byMonth : []).filter(
    (m): m is number => typeof m === 'number' && m >= 1 && m <= 12,
  )
  if (r.bySetPos != null && !(Array.isArray(r.bySetPos) && r.bySetPos.length === 0)) return null
  let cron: string | null = null
  if (freq === 'hourly') cron = `${min} ${interval > 1 ? `*/${interval}` : '*'} * * ${week}`
  else if (freq === 'daily') cron = interval > 1 ? null : `${min} ${hrs} * * ${week}`
  else if (freq === 'weekly') cron = interval > 1 ? null : `${min} ${hrs} * * ${week === '*' ? '1' : week}`
  else if (freq === 'monthly')
    cron = interval > 1 || !monthDays.length ? null : `${min} ${hrs} ${monthDays.join(',')} * *`
  else if (freq === 'yearly')
    cron =
      monthDays.length && months.length ? `${min} ${hrs} ${monthDays.join(',')} ${months.join(',')} *` : null
  return cron && validate(cron) === null ? cron : null
}

export function swapMentions(text: string, names: Map<string, string>): string {
  if (!names.size) return text
  return text.replace(
    /(^|[^\w.@/])@([a-z0-9][a-z0-9_.-]*[a-z0-9]|[a-z0-9])(?![\w/-])/gi,
    (every, before, h) => {
      const name = names.get(String(h).toLowerCase())
      return name ? `${before}@${name}` : every
    },
  )
}

export function ofBundle(b: Record<string, unknown>): TeamPackage {
  const source = obj(b.source) ? b.source : {}
  const agents = list(b.agents).filter(obj)
  const names = new Map<string, string>()
  for (const a of agents) {
    const h = txt(a.handle, 200).toLowerCase()
    const n = txt(a.name, 200).trim()
    if (h && n && h !== n.toLowerCase()) names.set(h, n)
  }
  const m = (s: string) => swapMentions(s, names)
  const ofOutside: OutsideItem[] = []
  const routines: PackageRoutine[] = []
  for (const r of list(b.routines).filter(obj)) {
    const t = obj(r.trigger) ? r.trigger : {}
    const name = txt(r.name, 500)
    let when: string | null = null
    let inIn: string | null = null
    let timezone: string | null = null
    if (typeof t.cron === 'string') {
      when = validate(t.cron.trim()) === null ? t.cron.trim() : null
      timezone = typeof t.timezone === 'string' ? t.timezone : null
    } else if (obj(t.rule)) {
      if (t.rule.freq === 'once') {
        const day = txt(t.rule.start, 10)
        const hour = txt(t.rule.time, 5) || '09:00'
        if (day) {
          when = 'once'
          inIn = `${day}T${hour}`
        }
      } else when = ruleForCron(t.rule)
      timezone = typeof t.rule.timezone === 'string' ? t.rule.timezone : null
    } else if (typeof t.at === 'string') {
      when = 'once'
      inIn = t.at
    } else if (t.webhook === true) when = 'webhook'
    if (!when) {
      ofOutside.push({ tipo: 'rotina', rotulo: name, motivo: 'teamExport.left.schedule' })
      continue
    }
    routines.push({
      chave: txt(r.key, 200),
      nome: name,
      agente: txt(r.agent, 200),
      instrucao: m(txt(r.prompt, 100_000)),
      canal: typeof r.channel === 'string' ? r.channel : null,
      quando: when,
      em: inIn,
      fuso: timezone,
      ativa: r.paused !== true,
    })
  }
  for (const t of list(b.todo).filter(obj)) {
    const type = txt(t.kind, 40) || 'configurar'
    ofOutside.push({
      tipo: type,
      rotulo: txt(t.label, 500),
      motivo: WHAT_TO_DO[type] ?? 'teamExport.todo.configure',
    })
  }
  for (const l of list(b.leftOut).filter(obj)) {
    const reason = BY_THAT_STAYED[txt(l.reason, 40)] ?? 'teamExport.left.notInFile'
    ofOutside.push({ tipo: txt(l.kind, 40), rotulo: txt(l.label, 500), motivo: reason })
  }
  return {
    formato: TEAM_FORMAT,
    versao: 1,
    origem: { app: txt(source.app, 40) || 'bundle', ref: txt(source.ref, 500), nome: txt(source.name, 200) },
    agentes: agents.map((a) => {
      const app = obj(a.appearance) ? a.appearance : {}
      return {
        chave: txt(a.key, 200),
        nome: txt(a.name, 200).trim() || txt(a.handle, 200),
        funcao: txt(a.role, 500),
        instrucoes: m(txt(a.instructions, 1_000_000)),
        cor: BUNDLE_COLORS[txt(app.color, 40)] ?? null,
        expressao: BUNDLE_EXPRESSIONS[txt(app.eyes, 40)] ?? null,
        chapeu: null,
        principal: a.builtin === 'right_hand',
        habilidades: list(a.skills).map((s) => txt(s, 200)),
      }
    }),
    habilidades: list(b.skills)
      .filter(obj)
      .map((s) => ({ chave: txt(s.key, 200), markdown: txt(s.markdown, 1_000_000) })),
    canais: list(b.channels)
      .filter(obj)
      .map((c) => ({
        chave: txt(c.key, 200),
        nome: txt(c.name, 200),
        descricao: m(txt(c.topic, 10_000)),
        agentes: list(c.agents)
          .filter(obj)
          .map((x) => ({ chave: txt(x.key, 200), sempre: x.autoReply === true })),
      })),
    rotinas: routines,
    memorias: list(b.notes)
      .filter(obj)
      .map((n) => {
        const title = txt(n.title, 300).trim()
        return {
          chave: txt(n.key, 200),
          agente: typeof n.agent === 'string' ? n.agent : null,
          titulo: title || null,
          texto: m(txt(n.content, 100_000).trim()),
        }
      }),
    deFora: ofOutside,
  }
}

export type ItemType = 'habilidade' | 'agente' | 'canal' | 'rotina' | 'memoria'
export const TYPE_ORDER: ItemType[] = ['habilidade', 'agente', 'canal', 'rotina', 'memoria']

export type ItemReason =
  | 'existe'
  | 'agente_fora'
  | 'canal_fora'
  | 'habilidade_invalida'
  | 'agenda_invalida'
  | 'repetido'
  | 'sem_ajustes'
  | 'sem_acesso'
  | 'falhou'

export interface TeamPlanItem {
  tipo: ItemType
  chave: string
  rotulo: string
  acao: 'criar' | 'atualizar' | 'igual' | 'pular'
  motivo?: ItemReason
  renomeado?: string
  cortado?: string[]
  segredoOculto?: boolean
  adotado?: boolean
  desligada?: boolean
  alvoId?: string
}

export const REASON_LABEL: Record<ItemReason, string> = withTexts({}, {
  existe: 'teamExport.reason.exists',
  agente_fora: 'teamExport.reason.agentMissing',
  canal_fora: 'teamExport.reason.channelMissing',
  habilidade_invalida: 'teamExport.reason.invalidSkill',
  agenda_invalida: 'teamExport.reason.invalidSchedule',
  repetido: 'teamExport.reason.duplicate',
  sem_ajustes: 'teamExport.reason.needsSettings',
  sem_acesso: 'teamExport.reason.noAccess',
  falhou: 'teamExport.reason.failed',
} satisfies Record<ItemReason, string>)

export function withoutSecret(text: string): { texto: string; oculto: boolean } {
  const clean = redact(text)
  return { texto: clean, oculto: clean !== text }
}

const READS_ENVIRONMENT =
  /([:=]\s*)((["']?)\$(?:\{[A-Z_][A-Z0-9_]*\}|[A-Z_][A-Z0-9_]*)\3(?=$|[\s;,)&|])|(?:process\.env|import\.meta\.env)\b[\w.]*|os\.(?:environ|getenv)\b)/g

export function fileWithoutSecret(text: string): { texto: string; oculto: boolean } {
  const kept: string[] = []
  const masked = text.replace(
    READS_ENVIRONMENT,
    (_, separator: string, reference: string) => `${separator}""§${kept.push(reference) - 1}§`,
  )
  const texto = redact(masked).replace(/""§(\d+)§/g, (_, i: string) => kept[Number(i)] ?? '')
  return { texto, oculto: texto !== text }
}

export function print(v: unknown): string {
  const s = JSON.stringify(v)
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36)
}

export function fits(text: string, max: number): { texto: string; cortou: boolean } {
  return text.length > max ? { texto: text.slice(0, max), cortou: true } : { texto: text, cortou: false }
}

export const PREVIEW_SNIPPET = 280

export function snippetPackage(p: TeamPackage, max = PREVIEW_SNIPPET): TeamPackage {
  const cut = (t: string) => {
    const c = fits(t, max)
    return c.cortou ? `${c.texto.trimEnd()}…` : c.texto
  }
  return {
    ...p,
    agentes: p.agentes.map((a) => ({ ...a, instrucoes: cut(a.instrucoes) })),
    habilidades: p.habilidades.map((h) => ({ ...h, markdown: cut(h.markdown) })),
    memorias: p.memorias.map((m) => ({ ...m, texto: cut(m.texto) })),
  }
}

export function countPackage(p: TeamPackage) {
  return {
    agentes: p.agentes.length,
    habilidades: p.habilidades.length,
    canais: p.canais.length,
    rotinas: p.rotinas.length,
    memorias: p.memorias.length,
    deFora: p.deFora.length,
  }
}

export function appearanceValidate(a: Pick<PackageAgent, 'cor' | 'expressao' | 'chapeu'>) {
  return {
    cor:
      a.cor && (BROTO_COLORS as readonly string[]).includes(a.cor)
        ? (a.cor as (typeof BROTO_COLORS)[number])
        : null,
    expressao:
      a.expressao && (BROTO_EXPRESSIONS as readonly string[]).includes(a.expressao)
        ? (a.expressao as (typeof BROTO_EXPRESSIONS)[number])
        : null,
    chapeu:
      a.chapeu && (BROTO_HATS as readonly string[]).includes(a.chapeu)
        ? (a.chapeu as (typeof BROTO_HATS)[number])
        : null,
  }
}
