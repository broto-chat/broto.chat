import {
  CONTRACT_FILE,
  type ContractChange,
  type ContractRule,
  compareRatchet,
  countFindings,
  DEFAULT_RATCHET,
  EXAMPLE_DEADLINE,
  environmentPath,
  environmentScript,
  environmentWithPath,
  outputFindings,
  type ProjectContract,
  proofCommand,
  proofFailures,
  quotes,
  type Ratchet,
  ratchetCandidates,
  requiredExamples,
  ruleCommand,
  ruleReport,
  validateContract,
} from '@broto/types/contract'
import { normalizeRatchet } from '@broto/types/contractLegacy'
import { EXTENSIONS_COMMAND, projectLanguages } from '@broto/types/initialContract'
import { patchId } from './patchId'
import { readIntegerFile } from './readIntegerFile'

export type ProjectContractRun = (
  command: string,
  seconds?: number,
) => Promise<{ codigo: number; saida: string; estouro: 'tempo' | 'saida' | null }>

export interface RunGate {
  nome: string
  ok: boolean
  saida: string
}

export interface Check {
  raiz: string
  sha: string
  repositorio: string | null
  ramo: string
  contrato: ProjectContract | null
  errosDoContrato: string[]
  piorou: ContractChange[]
  melhorou: ContractChange[]
  relatorioRegras: string
  falhasDosExemplos: string[]
  semExemplos: string[]
  portoes: RunGate[]
  ok: boolean
  patchId?: string | null
  ambiente?: string[]
  ratchetFile?: string
}

export const MAX_CALL_A_PERSON_ATTEMPTS_BEFORE = 3
const VALID_CHECK_BY_MS = 6 * 3_600_000
const MARK = '@@broto-regra '
const PROOF_MARK = '@@broto-prova '

export function splitByMark(output: string, mark: string): Map<string, string> {
  const parts = new Map<string, string[]>()
  let current: string | null = null
  for (const line of output.split('\n')) {
    if (line.startsWith(mark)) {
      current = line.slice(mark.length).trim()
      parts.set(current, [])
    } else if (current) parts.get(current)?.push(line)
  }
  return new Map([...parts].map(([id, lines]) => [id, lines.join('\n')]))
}

export async function rootLanguages(execute: ProjectContractRun, root: string) {
  const ext = await execute(`cd ${quotes(root)} && ${EXTENSIONS_COMMAND}`, 60)
  return projectLanguages(ext.saida)
}

export async function provenRules(
  execute: ProjectContractRun,
  candidate: ContractRule[],
): Promise<{ regras: ContractRule[]; semProva: string[] }> {
  if (!candidate.length) return { regras: [], semProva: [] }
  const proofs = await execute(
    candidate.map((r) => `echo ${quotes(PROOF_MARK + r.id)}; ${proofCommand(r)}`).join('; '),
    120,
  )
  const byProof = splitByMark(proofs.saida, PROOF_MARK)
  const proven = (r: ContractRule) => !proofFailures(r, byProof.get(r.id) ?? '').length
  return {
    regras: candidate.filter(proven),
    semProva: candidate.filter((r) => !proven(r)).map((r) => r.id),
  }
}

export async function ruleFindings(execute: ProjectContractRun, root: string, rules: ContractRule[]) {
  if (!rules.length) return []
  const r = await execute(
    `cd ${quotes(root)} && ${rules.map((x) => `echo ${quotes(MARK + x.id)}; ${ruleCommand(x)} || true`).join('; ')}`,
    120,
  )
  const byRule = splitByMark(r.saida, MARK)
  return rules.flatMap((x) => outputFindings(x, byRule.get(x.id) ?? ''))
}

export function remoteRepository(url: string): string | null {
  const m = /github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url.trim())
  return m ? `${m[1]}/${m[2]}`.toLowerCase() : null
}

export function commandFolder(command: string): string {
  const m = /^\s*cd\s+("[^"]+"|'[^']+'|[^\s&;|]+)\s*(?:&&|;)/.exec(command)
  if (!m) return '.'
  return (m[1] as string).replace(/^["']|["']$/g, '')
}

export const mergeGhByThe = (command: string) => /(^|[\s;&|(])gh\s+pr\s+merge\b/.test(command)

export const mergeAppByThe = (name: string) => /(^|__|_)merge_pull_request$/.test(name)

export async function readRatchetFile(
  execute: ProjectContractRun,
  inRoot: string,
  contract: Pick<ProjectContract, 'ratchet'> | null,
): Promise<{ path: string; ratchet: Ratchet }> {
  const candidates = ratchetCandidates(contract)
  for (const path of candidates) {
    const read = await readIntegerFile(execute, inRoot, quotes(path))
    if (read.codigo !== 0 || !read.saida.trim()) continue
    try {
      return { path, ratchet: normalizeRatchet(JSON.parse(read.saida)) as Ratchet }
    } catch {
      return { path, ratchet: {} }
    }
  }
  return { path: candidates[0] as string, ratchet: {} }
}

export const openPrGhByThe = (command: string) => /(^|[\s;&|(])gh\s+pr\s+(create|ready|merge)\b/.test(command)

export const openPrAppByThe = (name: string) => /(^|__|_)(create_pull_request|merge_pull_request)$/.test(name)

export async function verifyProject(
  execute: ProjectContractRun,
  folder: string,
  withGates: boolean,
  now = Date.now(),
): Promise<Check> {
  const cd = `cd ${quotes(folder)} && `
  const git = await execute(
    `${cd}git rev-parse --show-toplevel && git rev-parse HEAD && git rev-parse --abbrev-ref HEAD && (git remote get-url origin 2>/dev/null || echo)`,
  )
  if (git.codigo !== 0) throw new Error(`${folder} is not a git repository`)
  const [root = '', sha = '', branch = '', remote = ''] = git.saida.split('\n').map((l) => l.trim())
  const repository = remoteRepository(remote)
  const diff = repository
    ? await execute(
        `cd ${quotes(root)} && base="$(git merge-base HEAD "$(git symbolic-ref -q --short refs/remotes/origin/HEAD || echo origin/main)")" && git diff --no-color --no-ext-diff -M --src-prefix=a/ --dst-prefix=b/ "$base" HEAD`,
        60,
      )
    : null
  const base: Check = {
    raiz: root,
    sha,
    ramo: branch,
    repositorio: repository,
    patchId: diff?.codigo === 0 && !diff.estouro ? patchId(diff.saida) : null,
    contrato: null,
    errosDoContrato: [],
    piorou: [],
    melhorou: [],
    relatorioRegras: '',
    falhasDosExemplos: [],
    semExemplos: [],
    portoes: [],
    ok: true,
  }
  const inRoot = `cd ${quotes(root)} && `
  const read = await readIntegerFile(execute, inRoot, CONTRACT_FILE)
  if (read.codigo !== 0 || !read.saida.trim()) return base
  let raw: unknown
  try {
    raw = JSON.parse(read.saida)
  } catch {
    return { ...base, errosDoContrato: ['broto.json is not valid JSON'], ok: false }
  }
  const v = validateContract(raw, { requireExamples: requiredExamples(now) })
  if (!v.ok) return { ...base, errosDoContrato: v.erros, ok: false }
  const contract = v.contrato

  const findings = await ruleFindings(execute, root, contract.rules)
  const withExamples = contract.rules.filter((r) => r.examples)
  const proofs = withExamples.length
    ? await execute(
        withExamples.map((r) => `echo ${quotes(PROOF_MARK + r.id)}; ${proofCommand(r)}`).join('; '),
        120,
      )
    : { saida: '' }
  const byProof = splitByMark(proofs.saida, PROOF_MARK)
  const exampleFailures = withExamples.flatMap((r) => proofFailures(r, byProof.get(r.id) ?? ''))
  const { path: ratchetFile, ratchet: saved } = await readRatchetFile(execute, inRoot, contract)
  const comp = compareRatchet(saved, countFindings(contract.rules, findings))

  const gates: RunGate[] = []
  let path: string[] = []
  if (withGates && contract.environment) {
    const r = await execute(`cd ${quotes(root)} || exit 1\n${environmentScript(contract.environment)}`, 900)
    path = environmentPath(r.saida)
    if (r.codigo !== 0 || r.estouro)
      gates.push({
        nome: 'environment',
        ok: false,
        saida: `${r.estouro === 'tempo' ? 'went over the limit of 900 s\n' : ''}${r.saida.slice(-3000)}`,
      })
  }
  if (withGates && !gates.length)
    for (const p of contract.gates) {
      const r = await execute(`${inRoot}${environmentWithPath(p.command, path)}`, p.seconds ?? 600)
      gates.push({
        nome: p.name,
        ok: r.codigo === 0 && !r.estouro,
        saida:
          (r.estouro === 'tempo' ? `went over the limit of ${p.seconds ?? 600} s\n` : '') +
          r.saida.slice(-3000),
      })
    }
  return {
    ...base,
    contrato: contract,
    ratchetFile,
    piorou: comp.piorou,
    melhorou: comp.melhorou,
    relatorioRegras: ruleReport(contract.rules, comp, findings),
    falhasDosExemplos: exampleFailures,
    semExemplos: contract.rules.filter((r) => !r.examples).map((r) => r.id),
    portoes: gates,
    ok: !comp.piorou.length && !exampleFailures.length && gates.every((p) => p.ok),
    ...(path.length ? { ambiente: path } : {}),
  }
}

const environmentText = (path: string[]) =>
  `This project asks for the broto.json environment, which broto prepared. In your commands here, start with: ${environmentWithPath('', path).replace(/ && $/, '')}`

const withoutTextExamples = (ids: string[]) =>
  `Rule(s) without examples: ${ids.join(', ')}. Add to each one "examples" with "matches" (what it catches) and "nonMatches" (what it lets through): that is how the rule proves it works. Until ${EXAMPLE_DEADLINE.split('-').reverse().join('/')} it is a warning; after that, a rule without examples makes the contract fail.`

export function checkText(v: Check, attempt: number): string {
  if (v.errosDoContrato.length)
    return `The broto.json of ${v.raiz} is invalid:\n${v.errosDoContrato.map((e) => `- ${e}`).join('\n')}\nFix the contract before going on.`
  if (!v.contrato)
    return `${v.raiz} has no broto.json: there are no gates to check. Run the project tests before opening the PR.`
  const parts: string[] = []
  if (v.ok) {
    parts.push(
      `Contract up to date in ${v.raiz} (${v.ramo}, ${v.sha.slice(0, 7)}): ${v.contrato.rules.length} rules` +
        (v.portoes.length ? ` and ${v.portoes.length} gates passed.` : '. The gates did not run this time.'),
    )
    if (v.semExemplos.length) parts.push(withoutTextExamples(v.semExemplos))
    if (v.ambiente?.length) parts.push(environmentText(v.ambiente))
    if (v.melhorou.length)
      parts.push(
        `You cleaned old cases in ${v.melhorou.length} file(s): lower the ratchet in the same PR (bun run verificar --descer, or update ${v.ratchetFile ?? v.contrato.ratchet ?? DEFAULT_RATCHET}).`,
      )
    return parts.join('\n')
  }
  parts.push(
    `The contract of ${v.raiz} did not pass (attempt ${attempt} of ${MAX_CALL_A_PERSON_ATTEMPTS_BEFORE}).`,
  )
  if (v.relatorioRegras) parts.push(`\nBroken rules:\n${v.relatorioRegras}`)
  if (v.falhasDosExemplos.length)
    parts.push(
      `\nRules that do not prove what they say (fix the pattern or the examples in broto.json):\n${v.falhasDosExemplos.map((f) => `- ${f}`).join('\n')}`,
    )
  for (const p of v.portoes.filter((x) => !x.ok)) parts.push(`\nGate ${p.nome} failed:\n${p.saida}`)
  parts.push(
    attempt >= MAX_CALL_A_PERSON_ATTEMPTS_BEFORE
      ? '\nThe attempts for this job are used up. Stop here: tell the person what fails, what you tried and ask how to proceed. Do not work around the rule or turn off the gate.'
      : '\nFix the cause (do not turn off the check or work around the rule) and run check_project again before opening the PR.',
  )
  return parts.join('\n')
}

interface Record {
  ok: boolean
  em: number
  execucaoId: string
  raiz: string
}

export class CheckRecord {
  private readonly porCommit = new Map<string, Record>()
  private readonly porRamo = new Map<string, Record>()
  private readonly porPatch = new Map<string, Record>()
  private readonly falhas = new Map<string, number>()
  private readonly comContrato = new Set<string>()

  constructor(private readonly agora: () => number = Date.now) {}

  note(agentId: string, runId: string, v: Check) {
    const r: Record = { ok: v.ok, em: this.agora(), execucaoId: runId, raiz: v.raiz }
    this.porCommit.set(`${agentId}|${v.raiz}|${v.sha}`, r)
    if (v.repositorio) {
      this.porRamo.set(`${agentId}|${v.repositorio}|${v.ramo}`, r)
      if (v.contrato) this.comContrato.add(v.repositorio)
      if (v.patchId) this.porPatch.set(`${agentId}|${v.repositorio}|${v.patchId}`, r)
    }
    const key = `${runId}|${v.raiz}`
    if (v.ok) this.falhas.delete(key)
    else this.falhas.set(key, (this.falhas.get(key) ?? 0) + 1)
    return this.falhas.get(key) ?? 0
  }

  attempts(runId: string, root: string) {
    return this.falhas.get(`${runId}|${root}`) ?? 0
  }

  passedInCommit(agentId: string, root: string, sha: string) {
    const r = this.porCommit.get(`${agentId}|${root}|${sha}`)
    return !!r && r.ok && this.agora() - r.em < VALID_CHECK_BY_MS
  }

  passedInPatch(agentId: string, repository: string, patchId: string) {
    const r = this.porPatch.get(`${agentId}|${repository.toLowerCase()}|${patchId}`)
    return !!r && r.ok && this.agora() - r.em < VALID_CHECK_BY_MS
  }

  passedInBranch(agentId: string, repository: string, branch: string) {
    const r = this.porRamo.get(`${agentId}|${repository.toLowerCase()}|${branch}`)
    return !!r && r.ok && this.agora() - r.em < VALID_CHECK_BY_MS
  }

  branchRoot(agentId: string, repository: string, branch: string) {
    return this.porRamo.get(`${agentId}|${repository.toLowerCase()}|${branch}`)?.raiz ?? null
  }

  hasContract(repository: string) {
    return this.comContrato.has(repository.toLowerCase())
  }
}

export const checks = new CheckRecord()
