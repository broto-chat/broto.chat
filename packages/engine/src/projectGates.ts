import { type ContractGate, quotes } from '@broto/types/contract'
import { type ProjectContractRun, splitByMark } from './projectContract'

const FILE_MARK = '@@broto-file '

const READ_WHOLE = ['package.json', 'pyproject.toml', 'Makefile', 'makefile']

export const GATE_FILES = [
  ...READ_WHOLE,
  'bun.lock',
  'bun.lockb',
  'pnpm-lock.yaml',
  'yarn.lock',
  'package-lock.json',
  'uv.lock',
  'poetry.lock',
  'go.mod',
  'Cargo.toml',
]

export type ProjectFiles = Map<string, string>

export interface FailingGate {
  gate: ContractGate
  reason: string
}

export interface GateProposal {
  passing: ContractGate[]
  failing: FailingGate[]
  already?: number
}

const SECONDS = { lint: 300, typecheck: 600, test: 900 }

const SCRIPTS: { name: string; scripts: string[]; seconds: number }[] = [
  { name: 'lint', scripts: ['lint'], seconds: SECONDS.lint },
  { name: 'typecheck', scripts: ['typecheck', 'type-check', 'types', 'tsc'], seconds: SECONDS.typecheck },
  { name: 'test', scripts: ['test'], seconds: SECONDS.test },
  { name: 'check', scripts: ['check'], seconds: SECONDS.test },
]

const runsForever = (script: string) =>
  /no test specified|(^|\s)--watch(\s|=true|$)|(^|\s)watch(\s|$)/.test(script)

function jsRunner(files: ProjectFiles) {
  if (files.has('bun.lock') || files.has('bun.lockb')) return 'bun run'
  if (files.has('pnpm-lock.yaml')) return 'pnpm run'
  if (files.has('yarn.lock')) return 'yarn run'
  return 'npm run'
}

function scriptsOf(packageJson: string): Record<string, string> {
  try {
    const scripts = (JSON.parse(packageJson) as { scripts?: unknown }).scripts
    if (!scripts || typeof scripts !== 'object') return {}
    return Object.fromEntries(
      Object.entries(scripts).filter((e): e is [string, string] => typeof e[1] === 'string'),
    )
  } catch {
    return {}
  }
}

function fromPackageJson(files: ProjectFiles): ContractGate[] {
  const pkg = files.get('package.json')
  if (pkg === undefined) return []
  const scripts = scriptsOf(pkg)
  const runner = jsRunner(files)
  return SCRIPTS.flatMap(({ name, scripts: names, seconds }) => {
    const script = names.find((n) => scripts[n] !== undefined && !runsForever(scripts[n] as string))
    return script ? [{ name, command: `${runner} ${script}`, seconds }] : []
  })
}

function fromPyproject(files: ProjectFiles): ContractGate[] {
  const py = files.get('pyproject.toml')
  if (py === undefined) return []
  const prefix = files.has('uv.lock') ? 'uv run ' : files.has('poetry.lock') ? 'poetry run ' : 'python -m '
  const out: ContractGate[] = []
  if (/\bruff\b/.test(py)) out.push({ name: 'ruff', command: `${prefix}ruff check .`, seconds: SECONDS.lint })
  if (/\bpytest\b/.test(py)) out.push({ name: 'pytest', command: `${prefix}pytest`, seconds: SECONDS.test })
  return out
}

function fromMakefile(files: ProjectFiles): ContractGate[] {
  const make = files.get('Makefile') ?? files.get('makefile')
  if (make === undefined) return []
  return (['lint', 'test'] as const)
    .filter((t) => new RegExp(`^${t}\\s*:`, 'm').test(make))
    .map((t) => ({ name: `make-${t}`, command: `make ${t}`, seconds: SECONDS[t] }))
}

export function gateCandidates(files: ProjectFiles): ContractGate[] {
  const out = [...fromPackageJson(files), ...fromPyproject(files)]
  if (files.has('go.mod'))
    out.push(
      { name: 'go-vet', command: 'go vet ./...', seconds: SECONDS.lint },
      { name: 'go-test', command: 'go test ./...', seconds: SECONDS.test },
    )
  if (files.has('Cargo.toml'))
    out.push(
      { name: 'cargo-clippy', command: 'cargo clippy', seconds: SECONDS.typecheck },
      { name: 'cargo-test', command: 'cargo test', seconds: SECONDS.test },
    )
  return [...out, ...fromMakefile(files)]
}

export async function readProjectFiles(execute: ProjectContractRun, root: string): Promise<ProjectFiles> {
  const script = GATE_FILES.map(
    (f) =>
      `if [ -f ${quotes(f)} ]; then echo ${quotes(FILE_MARK + f)}; ${READ_WHOLE.includes(f) ? `head -c 200000 ${quotes(f)}; echo` : 'true'}; fi`,
  ).join('; ')
  const r = await execute(`cd ${quotes(root)} && ${script}`, 60)
  return splitByMark(r.saida, FILE_MARK)
}

const lastLines = (output: string) =>
  output
    .trim()
    .split('\n')
    .filter((l) => l.trim())
    .slice(-3)
    .join(' | ')
    .slice(0, 300)

export async function proposeGates(
  execute: ProjectContractRun,
  root: string,
  existing: ContractGate[] = [],
): Promise<GateProposal> {
  const taken = new Set(existing.flatMap((g) => [g.name, g.command.trim()]))
  const all = gateCandidates(await readProjectFiles(execute, root))
  const candidates = all.filter((g) => !taken.has(g.name) && !taken.has(g.command))
  const proposal: GateProposal = { passing: [], failing: [], already: all.length - candidates.length }
  for (const gate of candidates) {
    const r = await execute(`cd ${quotes(root)} && ${gate.command}`, gate.seconds)
    if (r.codigo === 0 && !r.estouro) proposal.passing.push(gate)
    else
      proposal.failing.push({
        gate,
        reason:
          r.estouro === 'tempo'
            ? `took longer than ${gate.seconds} s`
            : `exit ${r.codigo}${lastLines(r.saida) ? `: ${lastLines(r.saida)}` : ''}`,
      })
  }
  return proposal
}

const listOf = (gates: ContractGate[]) => gates.map((g) => `${g.name} (${g.command})`).join(', ')

export function textGates(p: GateProposal): string {
  const parts: string[] = []
  if (p.passing.length)
    parts.push(`Gates from the project's own scripts, passing today: ${listOf(p.passing)}.`)
  if (p.failing.length)
    parts.push(
      `Left out because they do not pass today: ${p.failing.map((f) => `${f.gate.name} (${f.gate.command}, ${f.reason})`).join('; ')}. ` +
        'If a dependency was missing, install it and run propose_contract again; otherwise tell the person.',
    )
  if (!p.passing.length && !p.failing.length && p.already)
    parts.push('Every check script found in the project is already a gate.')
  else if (!p.passing.length && !p.failing.length)
    parts.push(
      'No check script found in the project (package.json, pyproject.toml, go.mod, Cargo.toml, Makefile): no gate.',
    )
  return parts.join(' ')
}
