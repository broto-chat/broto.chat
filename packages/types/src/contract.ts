import {
  LEGACY_PERFORMANCE_FILE,
  LEGACY_RATCHET_FILE,
  normalizeContract,
  normalizeMap,
} from './contractLegacy'
import { translate } from './i18n'
import { environmentProblems, type ProjectEnvironment } from './projectEnvironment'

export * from './projectEnvironment'

export interface ContractGate {
  name: string
  command: string
  seconds?: number
}

interface RuleBase {
  id: string
  files: string[]
  message: string
}

export interface DefaultRule extends RuleBase {
  pattern: string
  type?: 'content' | 'file'
  examples?: RuleExamples
}

export interface LineRule extends RuleBase {
  type: 'lines'
  limit: number
  examples?: LineExamples
}

export type ContractRule = DefaultRule | LineRule

export type RuleType = NonNullable<ContractRule['type']>

export interface RuleExamples {
  matches: string[]
  nonMatches: string[]
}

export interface LineExamples {
  matches: number[]
  nonMatches: number[]
}

export const PROOF_LINE_MAXIMUM = 100_000

export const EXAMPLE_DEADLINE = '2027-03-31'

export const requiredExamples = (now: number) => now > Date.parse(`${EXAMPLE_DEADLINE}T23:59:59.999-03:00`)

export interface ValidationOptions {
  requireExamples?: boolean
}

export interface ContractProofs {
  build?: string
  start?: string
  address: string
  functions?: string[]
  beforeOpening?: string
}

export interface MapFunction {
  id: string
  nome: string
  rota: string
  oQue: string
  pilotagem?: FunctionPiloting
}

export type PilotTarget =
  { role: string; name?: string } | { label: string } | { action: string } | { text: string }

export type PilotStep =
  | { clicar: PilotTarget }
  | { digitar: string; em: PilotTarget }
  | { tecla: PilotKey }
  | { esperar: PilotTarget }
  | { retrato: string }

export const PILOT_KEYS = ['Enter', 'Escape', 'Tab', 'ArrowDown', 'ArrowUp'] as const

export type PilotKey = (typeof PILOT_KEYS)[number]

export const PILOT_ROLES = [
  'button',
  'link',
  'tab',
  'textbox',
  'heading',
  'checkbox',
  'menuitem',
  'radio',
  'option',
] as const

export interface FunctionPiloting {
  comoChegar: string[]
  partida?: string
  passos: PilotStep[]
  efeito: { oQue: string; rota?: string; ver?: PilotTarget[] }
}

export function targetProblems(raw: unknown, where: string): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    return [`${where}: target is an object with role, label, action or text`]
  const a = raw as Record<string, unknown>
  const keys = ['role', 'label', 'action', 'text'].filter((k) => a[k] !== undefined)
  if (keys.length !== 1) return [`${where}: target has exactly one of role, label, action or text`]
  const k = keys[0] as string
  if (!isText(a[k])) return [`${where}.${k} needs text`]
  if (k === 'role' && !(PILOT_ROLES as readonly string[]).includes(a.role as string))
    return [`${where}.role is one of ${PILOT_ROLES.join(', ')}`]
  if (a.name !== undefined && (k !== 'role' || !isText(a.name))) return [`${where}.name only works with role`]
  return []
}

function stepProblems(raw: unknown, where: string): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [`${where}: step is an object`]
  const p = raw as Record<string, unknown>
  if (p.clicar !== undefined) return targetProblems(p.clicar, `${where}.clicar`)
  if (p.esperar !== undefined) return targetProblems(p.esperar, `${where}.esperar`)
  if (p.digitar !== undefined)
    return [
      ...(typeof p.digitar === 'string' ? [] : [`${where}.digitar needs the text`]),
      ...targetProblems(p.em, `${where}.em`),
    ]
  if (p.tecla !== undefined)
    return (PILOT_KEYS as readonly unknown[]).includes(p.tecla)
      ? []
      : [`${where}.tecla is one of ${PILOT_KEYS.join(', ')}`]
  if (p.retrato !== undefined)
    return isText(p.retrato) && ID.test(p.retrato)
      ? []
      : [`${where}.retrato is a lowercase name with hyphens`]
  return [`${where}: step is clicar, digitar, tecla, esperar or retrato`]
}

export function pilotingProblems(raw: unknown, where: string): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [`${where}: pilotagem is an object`]
  const p = raw as Record<string, unknown>
  const errors: string[] = []
  if (!Array.isArray(p.comoChegar) || !p.comoChegar.length || !p.comoChegar.every(isText))
    errors.push(`${where}.comoChegar is the list of the path, from the point of view of whoever uses it`)
  if (p.partida !== undefined && !(isText(p.partida) && p.partida.startsWith('/')))
    errors.push(`${where}.partida starts with /`)
  if (!Array.isArray(p.passos) || !p.passos.length) errors.push(`${where}.passos needs at least one step`)
  else for (const [i, x] of p.passos.entries()) errors.push(...stepProblems(x, `${where}.passos[${i}]`))
  const e = (p.efeito ?? null) as Record<string, unknown> | null
  if (!e || !isText(e.oQue)) errors.push(`${where}.efeito.oQue says what is seen at the end`)
  else {
    if (e.rota !== undefined && !(isText(e.rota) && e.rota.startsWith('/')))
      errors.push(`${where}.efeito.rota starts with /`)
    if (e.ver !== undefined && !Array.isArray(e.ver)) errors.push(`${where}.efeito.ver is a list of targets`)
    else
      for (const [i, a] of ((e.ver as unknown[]) ?? []).entries())
        errors.push(...targetProblems(a, `${where}.efeito.ver[${i}]`))
    if (e.rota === undefined && !(e.ver as unknown[] | undefined)?.length)
      errors.push(`${where}.efeito needs rota or ver to check`)
  }
  return errors
}

export interface FunctionMap {
  versao: 1
  funcoes: MapFunction[]
}

export function validateMap(
  input: unknown,
): { ok: true; mapa: FunctionMap } | { ok: false; erros: string[] } {
  const errors: string[] = []
  const b = (normalizeMap(input) ?? {}) as Record<string, unknown>
  if (b.versao !== 1) errors.push('versao must be 1')
  if (!Array.isArray(b.funcoes) || !b.funcoes.length) errors.push('funcoes must be a list with at least one')
  const ids = new Set<string>()
  for (const [i, f] of (Array.isArray(b.funcoes) ? b.funcoes : []).entries()) {
    const x = (f ?? {}) as Record<string, unknown>
    if (!isText(x.id) || !ID.test(x.id)) errors.push(`funcoes[${i}]: id in lowercase with hyphens`)
    else if (ids.has(x.id)) errors.push(`funcoes[${i}]: duplicate id "${x.id}"`)
    else ids.add(x.id)
    if (!isText(x.nome)) errors.push(`funcoes[${i}]: missing name`)
    if (!isText(x.rota) || !x.rota.startsWith('/')) errors.push(`funcoes[${i}]: rota starts with /`)
    if (!isText(x.oQue)) errors.push(`funcoes[${i}]: missing what the person does there`)
    if (x.pilotagem !== undefined) errors.push(...pilotingProblems(x.pilotagem, `funcoes[${i}].pilotagem`))
  }
  if (errors.length) return { ok: false, erros: errors }
  return { ok: true, mapa: b as unknown as FunctionMap }
}

const ROUTE_PLACEHOLDER = /\{(route|rota)\}/

export const routeAddress = (address: string, route: string) =>
  ROUTE_PLACEHOLDER.test(address)
    ? address.replace(ROUTE_PLACEHOLDER, route)
    : `${address.replace(/\/$/, '')}${route}`

export type ConfidenceLevel = 0 | 1 | 2 | 3

export interface ProjectContract {
  version: 1
  gates: ContractGate[]
  rules: ContractRule[]
  ratchet?: string
  map?: string
  performance?: string
  proofs?: ContractProofs
  confidence?: { level: ConfidenceLevel }
  environment?: ProjectEnvironment
}

export const CONTRACT_FILE = 'broto.json'
export const DEFAULT_RATCHET = 'broto.ratchet.json'
export const DEFAULT_PERFORMANCE = 'broto.performance.json'

export const ratchetCandidates = (contract?: Pick<ProjectContract, 'ratchet'> | null): string[] =>
  contract?.ratchet ? [contract.ratchet] : [DEFAULT_RATCHET, LEGACY_RATCHET_FILE]

export const performanceCandidates = (contract?: Pick<ProjectContract, 'performance'> | null): string[] =>
  contract?.performance ? [contract.performance] : [DEFAULT_PERFORMANCE, LEGACY_PERFORMANCE_FILE]

export function firstExisting(candidates: string[], exists: (path: string) => boolean): string {
  return candidates.find(exists) ?? (candidates[0] as string)
}

export type Ratchet = Record<string, Record<string, number>>

export interface ContractFinding {
  regra: string
  arquivo: string
  linha: number
  trecho: string
  ocorrencias?: number
}

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0

export function validateContract(
  input: unknown,
  options: ValidationOptions = {},
): { ok: true; contrato: ProjectContract } | { ok: false; erros: string[] } {
  const errors: string[] = []
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return { ok: false, erros: ['broto.json must be an object'] }
  const b = normalizeContract(input) as Record<string, unknown>
  if (b.version !== 1) errors.push('version must be 1')
  const gates = Array.isArray(b.gates) ? b.gates : []
  if (b.gates !== undefined && !Array.isArray(b.gates)) errors.push('gates must be a list')
  const names = new Set<string>()
  gates.forEach((p, i) => {
    const x = p as Record<string, unknown>
    if (!isText(x?.name)) errors.push(`gates[${i}]: missing name`)
    else if (names.has(x.name)) errors.push(`gates[${i}]: duplicate name "${x.name}"`)
    else names.add(x.name)
    if (!isText(x?.command)) errors.push(`gates[${i}]: missing command`)
    if (x?.seconds !== undefined && !(typeof x.seconds === 'number' && x.seconds > 0))
      errors.push(`gates[${i}]: seconds must be a positive number`)
  })
  const rules = Array.isArray(b.rules) ? b.rules : []
  if (b.rules !== undefined && !Array.isArray(b.rules)) errors.push('rules must be a list')
  const ids = new Set<string>()
  rules.forEach((r, i) => {
    const x = r as Record<string, unknown>
    if (!isText(x?.id) || !ID.test(x.id))
      errors.push(`rules[${i}]: id in lowercase with hyphens, like "color-only-by-token"`)
    else if (ids.has(x.id)) errors.push(`rules[${i}]: duplicate id "${x.id}"`)
    else ids.add(x.id)
    const type = x?.type ?? 'content'
    if (type !== 'content' && type !== 'file' && type !== 'lines')
      errors.push(`rules[${i}]: type is "content", "file" or "lines"`)
    if (type === 'lines') {
      if (!(typeof x.limit === 'number' && Number.isInteger(x.limit) && x.limit > 0))
        errors.push(`rules[${i}]: limit must be a whole number of lines`)
    } else if (!isText(x?.pattern)) errors.push(`rules[${i}]: missing pattern`)
    else {
      try {
        new RegExp(x.pattern)
      } catch {
        errors.push(`rules[${i}]: invalid pattern`)
      }
    }
    if (!Array.isArray(x?.files) || !x.files.length || !x.files.every(isText))
      errors.push(`rules[${i}]: files must be a list of paths`)
    if (!isText(x?.message)) errors.push(`rules[${i}]: missing the message on how to fix it`)
    if (x?.examples === undefined) {
      if (options.requireExamples)
        errors.push(`rules[${i}]: missing the examples (matches and nonMatches) that prove the rule works`)
    } else for (const p of exampleProblems(type as RuleType, x.examples)) errors.push(`rules[${i}]: ${p}`)
  })
  const level = (b.confidence as Record<string, unknown> | undefined)?.level
  if (b.confidence !== undefined && ![0, 1, 2, 3].includes(level as number))
    errors.push('confidence.level goes from 0 to 3')
  if (b.environment !== undefined) errors.push(...environmentProblems(b.environment))
  for (const k of ['ratchet', 'map', 'performance'] as const)
    if (b[k] !== undefined && !isText(b[k])) errors.push(`${k} must be a path`)
  const proofs = b.proofs as Record<string, unknown> | undefined
  if (proofs !== undefined && !isText(proofs?.address))
    errors.push('proofs.address needs the address of the screens')
  else if (proofs !== undefined) {
    const reason = proofAddressProblem(proofs.address as string)
    if (reason) errors.push(`proofs.address ${reason}`)
  }
  if (errors.length) return { ok: false, erros: errors }
  return {
    ok: true,
    contrato: {
      ...(b as unknown as ProjectContract),
      gates: gates as ContractGate[],
      rules: rules as ContractRule[],
    },
  }
}

export function proofAddressProblem(address: string): string | null {
  const e = address.trim()
  if (/\s/.test(e) || [...e].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127))
    return 'cannot contain spaces or control characters'
  const schema = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(e)?.[1]?.toLowerCase()
  if (schema === 'http' || schema === 'https') {
    let url: URL
    try {
      url = new URL(e.replace(ROUTE_PLACEHOLDER, '/'))
    } catch {
      return 'is not a valid address'
    }
    if (url.username || url.password) return 'cannot contain a user or password'
    const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
    const local = host === 'localhost' || host === '::1' || /^127(\.\d{1,3}){3}$/.test(host)
    return local ? null : 'must be localhost: the proofs only run in a test or demo environment'
  }
  if (schema && schema.length > 1) return 'must be localhost or a file in the repository'
  if (e.startsWith('/') || e.startsWith('\\') || /^[A-Za-z]:/.test(e)) return 'cannot be an absolute path'
  if (e.split(/[\\/#?]/).includes('..')) return 'cannot leave the repository folder (..)'
  return null
}

export const quotes = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`

export const RULE_LOCALE = 'C.UTF-8'

export function ruleArgv(r: ContractRule): string[] {
  if (r.type === 'file')
    return ['git', 'ls-files', '--cached', '--others', '--exclude-standard', '--', ...r.files]
  if (r.type === 'lines') return ['git', 'grep', '--untracked', '-cI', '-e', '', '--', ...r.files]
  return ['git', 'grep', '--untracked', '-nIE', '-e', r.pattern, '--', ...r.files]
}

const inRuleLocale = (argv: string[]) => `LC_ALL=${RULE_LOCALE} ${argv.map(quotes).join(' ')}`

export const ruleCommand = (r: ContractRule) => inRuleLocale(ruleArgv(r))

export function outputFindings(r: ContractRule, output: string): ContractFinding[] {
  const lines = output.split('\n').filter((l) => l.length)
  if (r.type === 'file') {
    const re = new RegExp(r.pattern)
    return lines
      .filter((l) => re.test(l))
      .map((file) => ({ regra: r.id, arquivo: file, linha: 0, trecho: file }))
  }
  if (r.type === 'lines') return limitAboveFiles(r, lines)
  const out: ContractFinding[] = []
  for (const l of lines) {
    const m = /^(.+?):(\d+):(.*)$/s.exec(l)
    if (m)
      out.push({
        regra: r.id,
        arquivo: m[1] as string,
        linha: Number(m[2]),
        trecho: (m[3] as string).trim().slice(0, 160),
      })
  }
  return out
}

function limitAboveFiles(r: LineRule, lines: string[]): ContractFinding[] {
  const out: ContractFinding[] = []
  for (const l of lines) {
    const m = /^(.+):(\d+)$/.exec(l)
    const total = Number(m?.[2])
    if (m && total > r.limit)
      out.push({
        regra: r.id,
        arquivo: m[1] as string,
        linha: 0,
        trecho: `${total} lines (limit ${r.limit})`,
        ocorrencias: total,
      })
  }
  return out
}

export function exampleProblems(type: RuleType, raw: unknown): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    return ['examples must be an object with matches and nonMatches']
  const b = raw as Record<string, unknown>
  const errors: string[] = []
  const seen = new Set<string>()
  for (const side of ['matches', 'nonMatches'] as const) {
    const list = b[side]
    if (!Array.isArray(list) || !list.length) {
      errors.push(`examples.${side} needs at least one example`)
      continue
    }
    for (const [i, ex] of list.entries()) {
      const where = `examples.${side}[${i}]`
      if (type === 'lines') {
        if (!(typeof ex === 'number' && Number.isInteger(ex) && ex > 0 && ex <= PROOF_LINE_MAXIMUM))
          errors.push(`${where} must be a number of lines, from 1 to ${PROOF_LINE_MAXIMUM}`)
        continue
      }
      if (!isText(ex) || ex.includes('\n')) {
        errors.push(`${where} must be a one-line text`)
        continue
      }
      if (type === 'file') {
        if (
          ex.startsWith('/') ||
          ex.includes('\\') ||
          ex.split('/').some((p) => p === '..' || p === '.' || !p)
        )
          errors.push(`${where} must be a relative path, without . or ..`)
        else if (seen.has(ex)) errors.push(`${where} repeats the path "${ex}"`)
        seen.add(ex)
      }
    }
  }
  return errors
}

export const PROOF_END_MARK = '@@broto-prova-fim'
export const PROOF_ERROR_MARK = '@@broto-prova-erro'

interface ProofFile {
  caminho: string
  conteudo: string | { linhas: number }
  exemplo: string
  casa: boolean
}

const proofPath = (match: boolean, i: number) => `${match ? 'casa' : 'nao-casa'}/${i}`

export function proofFiles(r: ContractRule): ProofFile[] {
  if (r.type === 'lines') {
    const ex = r.examples ?? { matches: [], nonMatches: [] }
    const side = (list: number[], match: boolean): ProofFile[] =>
      list.map((n, i) => ({
        caminho: proofPath(match, i),
        conteudo: { linhas: n },
        exemplo: `${n} lines`,
        casa: match,
      }))
    return [...side(ex.matches, true), ...side(ex.nonMatches, false)]
  }
  const ex = r.examples ?? { matches: [], nonMatches: [] }
  const side = (list: string[], match: boolean): ProofFile[] =>
    list.map((example, i) =>
      r.type === 'file'
        ? { caminho: example, conteudo: '', exemplo: example, casa: match }
        : { caminho: proofPath(match, i), conteudo: `${example}\n`, exemplo: example, casa: match },
    )
  return [...side(ex.matches, true), ...side(ex.nonMatches, false)]
}

const base64 = (s: string) =>
  btoa(Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join(''))

function proofEngineCommand(r: ContractRule, files: ProofFile[]): string {
  if (r.type === 'file') return ruleCommand(r)
  const search = r.type === 'lines' ? ['-cI', '-e', ''] : ['-nIE', '-e', r.pattern]
  return inRuleLocale(['git', 'grep', '--no-index', ...search, '--', ...files.map((a) => a.caminho)])
}

const writeInProof = (a: ProofFile) =>
  typeof a.conteudo === 'string'
    ? `printf %s ${quotes(base64(a.conteudo))} | base64 -d > ${quotes(a.caminho)}`
    : `awk 'BEGIN { for (i = 0; i < ${a.conteudo.linhas}; i++) print "x" }' > ${quotes(a.caminho)}`

export function proofCommand(r: ContractRule): string {
  const files = proofFiles(r)
  const write = files.map((a) => `mkdir -p "$(dirname ${quotes(a.caminho)})" && ${writeInProof(a)}`)
  return [
    '(',
    'd="$(mktemp -d)" && e="$(mktemp)" && trap \'rm -rf "$d" "$e"\' EXIT && cd "$d" &&',
    ...(r.type === 'file' ? ['git init -q . >/dev/null 2>&1 &&'] : []),
    ...write.map((w) => `${w} &&`),
    `{ ${proofEngineCommand(r, files)} 2>"$e"; c=$?;`,
    `[ "$c" -le 1 ] || echo "${PROOF_ERROR_MARK} $c $(head -c 300 "$e" | tr '\\n' ' ')";`,
    `echo ${PROOF_END_MARK}; }`,
    ')',
  ].join(' ')
}

export function proofFailures(r: ContractRule, output: string): string[] {
  const lines = output.split('\n')
  const end = lines.findIndex((l) => l.trim() === PROOF_END_MARK)
  if (end < 0) return [`rule ${r.id}: the proof of the examples did not run`]
  const error = lines.slice(0, end).find((l) => l.startsWith(PROOF_ERROR_MARK))
  if (error)
    return [
      `rule ${r.id}: git rejected the pattern in the proof (${error.slice(PROOF_ERROR_MARK.length).trim()})`,
    ]
  const taken = new Set(outputFindings(r, lines.slice(0, end).join('\n')).map((a) => a.arquivo))
  const failures: string[] = []
  for (const a of proofFiles(r)) {
    if (a.casa && !taken.has(a.caminho))
      failures.push(`rule ${r.id}: the example "${a.exemplo}" should be caught and is not`)
    if (!a.casa && taken.has(a.caminho))
      failures.push(`rule ${r.id}: the example "${a.exemplo}" should not be caught and is`)
  }
  return failures
}

export function countFindings(rules: ContractRule[], findings: ContractFinding[]): Ratchet {
  const count = new Map<string, Map<string, number>>()
  for (const r of rules) count.set(r.id, new Map())
  for (const a of findings) {
    const byFile = count.get(a.regra) ?? new Map<string, number>()
    byFile.set(a.arquivo, (byFile.get(a.arquivo) ?? 0) + (a.ocorrencias ?? 1))
    count.set(a.regra, byFile)
  }
  return Object.fromEntries([...count].map(([rule, byFile]) => [rule, Object.fromEntries(byFile)]))
}

export interface ContractChange {
  regra: string
  arquivo: string
  antes: number
  agora: number
}

export interface ContractComparison {
  piorou: ContractChange[]
  melhorou: ContractChange[]
}

const ofKey = <T>(o: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(o, key) ? o[key] : undefined

export function compareRatchet(saved: Ratchet, current: Ratchet): ContractComparison {
  const worsened: ContractChange[] = []
  const improved: ContractChange[] = []
  const rules = new Set([...Object.keys(saved), ...Object.keys(current)])
  for (const rule of rules) {
    const g = ofKey(saved, rule) ?? {}
    const a = ofKey(current, rule) ?? {}
    for (const file of new Set([...Object.keys(g), ...Object.keys(a)])) {
      const before = ofKey(g, file) ?? 0
      const now = ofKey(a, file) ?? 0
      if (now > before) worsened.push({ regra: rule, arquivo: file, antes: before, agora: now })
      else if (now < before) improved.push({ regra: rule, arquivo: file, antes: before, agora: now })
    }
  }
  const order = (x: ContractChange, y: ContractChange) =>
    x.regra.localeCompare(y.regra) || x.arquivo.localeCompare(y.arquivo)
  return { piorou: worsened.sort(order), melhorou: improved.sort(order) }
}

export function lowerRatchet(saved: Ratchet, current: Ratchet, rules: ContractRule[]): Ratchet {
  return Object.fromEntries(
    rules.map(({ id }) => {
      const g = ofKey(saved, id) ?? {}
      const a = ofKey(current, id) ?? {}
      const byFile = Object.keys(g)
        .sort()
        .map((file) => [file, Math.min(g[file] as number, ofKey(a, file) ?? 0)] as const)
        .filter(([, n]) => n > 0)
      return [id, Object.fromEntries(byFile)]
    }),
  )
}

export function initialRatchet(current: Ratchet): Ratchet {
  return Object.fromEntries(
    Object.keys(current)
      .sort()
      .map((rule) => {
        const ofRule = current[rule] ?? {}
        return [
          rule,
          Object.fromEntries(
            Object.keys(ofRule)
              .sort()
              .map((file) => [file, ofRule[file] as number]),
          ),
        ]
      }),
  )
}

export const ratchetTotal = (c: Ratchet) =>
  Object.values(c).reduce((s, byFile) => s + Object.values(byFile).reduce((x, n) => x + n, 0), 0)

export function ruleReport(
  rules: ContractRule[],
  comp: ContractComparison,
  findings: ContractFinding[],
): string {
  if (!comp.piorou.length) return ''
  const byId = new Map(rules.map((r) => [r.id, r]))
  const parts: string[] = []
  for (const id of [...new Set(comp.piorou.map((m) => m.regra))]) {
    const r = byId.get(id)
    parts.push(`Rule ${id}: ${r?.message ?? ''}`)
    for (const m of comp.piorou.filter((x) => x.regra === id)) {
      parts.push(`  ${m.arquivo}: ${m.antes ? `had ${m.antes}, now ${m.agora}` : `${m.agora} new`}`)
      for (const a of findings.filter((x) => x.regra === id && x.arquivo === m.arquivo).slice(0, 5))
        parts.push(a.linha ? `    line ${a.linha}: ${a.trecho}` : `    ${a.trecho}`)
    }
  }
  return parts.join('\n')
}

export const ruleRequest = (fix: string) =>
  translate('chatPrompt.ruleFromFix', {
    fix: fix.trim().split('\n').join('\n> '),
  })

export function contractWithRule(contract: ProjectContract | null, r: ContractRule): ProjectContract {
  const base: ProjectContract = contract ?? { version: 1, gates: [], rules: [] }
  return { ...base, rules: [...base.rules.filter((x) => x.id !== r.id), r] }
}

export interface ProjectHealth {
  entregas: number
  reversoes: number
  verificacoes: boolean[]
}

export const READINESS = {
  minEntregas: 10,
  maxTaxaReversao: 0.02,
  minVerificacoes: 5,
  minTaxaVerificacao: 0.8,
}

export const LEVEL_NAMES: Record<ConfidenceLevel, string> = {
  0: 'the person reviews everything',
  1: 'the person reviews the proofs',
  2: 'merges on its own with gates and proofs',
  3: 'merges on its own with gates',
}

export function readiness(
  level: ConfidenceLevel,
  contract: ProjectContract,
  health: ProjectHealth,
  hasProof: boolean,
): { pode: boolean; motivos: string[] } {
  const reasons: string[] = []
  if (level < 2)
    return {
      pode: false,
      motivos: [`in this project ${LEVEL_NAMES[level]} (level ${level}): the person is who merges`],
    }
  if (!contract.gates.length) reasons.push('the contract has no gates')
  if (level === 2 && !hasProof) reasons.push('level 2 requires a proof attached to the task (attach_proof)')
  if (health.entregas < READINESS.minEntregas)
    reasons.push(
      `only ${health.entregas} deliveries in the last 30 days; the loop needs ${READINESS.minEntregas} to prove itself`,
    )
  else if (health.reversoes / health.entregas > READINESS.maxTaxaReversao)
    reasons.push(
      `${health.reversoes} of ${health.entregas} deliveries were reverted (${Math.round((health.reversoes / health.entregas) * 1000) / 10}%); the limit is ${READINESS.maxTaxaReversao * 100}%`,
    )
  const v = health.verificacoes
  if (v.length < READINESS.minVerificacoes)
    reasons.push(`only ${v.length} contract checks recorded; it needs ${READINESS.minVerificacoes}`)
  else if (v.filter(Boolean).length / v.length < READINESS.minTaxaVerificacao)
    reasons.push(`fewer than ${READINESS.minTaxaVerificacao * 100}% of the latest checks passed`)
  return { pode: !reasons.length, motivos: reasons }
}

export function confidenceFile(
  path: string,
  contract?: Pick<ProjectContract, 'ratchet' | 'map' | 'performance'> | null,
): boolean {
  const c = path.replace(/^\.?\//, '').replace(/\\/g, '/')
  const fixed = [
    CONTRACT_FILE,
    DEFAULT_RATCHET,
    DEFAULT_PERFORMANCE,
    LEGACY_RATCHET_FILE,
    LEGACY_PERFORMANCE_FILE,
    'docs/mapa-de-funcoes.json',
  ]
  if (contract?.ratchet) fixed.push(contract.ratchet.replace(/^\.?\//, ''))
  if (contract?.map) fixed.push(contract.map.replace(/^\.?\//, ''))
  if (contract?.performance) fixed.push(contract.performance.replace(/^\.?\//, ''))
  return (
    fixed.includes(c) ||
    c.startsWith('.github/') ||
    c.startsWith('provas/') ||
    c.startsWith('docs/provas/') ||
    c.startsWith('scripts/prova') ||
    c.startsWith('scripts/verificar') ||
    /^scripts\/([a-z]+-)?proof/.test(c) ||
    c.startsWith('scripts/verify')
  )
}
