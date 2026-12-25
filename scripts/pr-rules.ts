import { readFileSync } from 'node:fs'

export interface PrCommit {
  sha: string
  autor: string
  mensagem: string
  pais: number
}

const TYPES = ['feat', 'fix', 'chore', 'docs', 'test', 'refactor', 'ci', 'perf', 'build', 'style', 'revert']
const FORMAT = new RegExp(`^(${TYPES.join('|')})(\\([\\p{L}\\p{N}._/,-]+\\))?!?: \\S`, 'u')
const ROBOS = /\[bot\]$|^app\/|^dependabot|^github-actions/i
const TRAVESSAO = /[—–]/

export const inFormat = (line: string) => FORMAT.test(line)

export function coautores(message: string): string[] {
  return message
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^co-authored-by:/i.test(l))
    .map((l) => l.slice(l.indexOf(':') + 1).trim())
}

export function checkCommit(c: PrCommit, fromOutside = false): string[] {
  const isMerge = c.pais > 1
  if (isMerge || ROBOS.test(c.autor)) return []
  const short = c.sha.slice(0, 7)
  const title = c.mensagem.split('\n')[0]?.trim() ?? ''
  const errors: string[] = []
  if (!inFormat(title))
    errors.push(`${short} "${title.slice(0, 80)}": the commit title must be type(scope): what changed`)
  const co = coautores(c.mensagem)
  if (!fromOutside && !co.some((x) => /^claude\b/i.test(x)))
    errors.push(`${short}: missing Co-Authored-By: Claude ... at the end of the message`)
  for (const x of co.filter((x) => !/^claude\b/i.test(x)))
    errors.push(
      `${short}: co-author "${(x.split('<')[0] ?? '').trim()}" is not valid; the only co-author is Claude`,
    )
  return errors
}

export interface PrForCheck {
  titulo: string
  corpo: string
  autor: string
  deFora: boolean
  commits: PrCommit[]
}

export function check(pr: PrForCheck): { erros: string[]; avisos: string[] } {
  const errors: string[] = []
  const notices: string[] = []
  const robo = ROBOS.test(pr.autor)
  if (!robo && !inFormat(pr.titulo))
    errors.push(`PR title "${pr.titulo.slice(0, 80)}": must be type(scope): what changed`)
  if (TRAVESSAO.test(pr.titulo)) errors.push('PR title with a dash: replace it with a colon, comma or period')
  for (const c of pr.commits) errors.push(...checkCommit(c, pr.deFora))
  if (!robo && !/#\d+|issues\/\d+/.test(pr.corpo))
    notices.push(
      'the PR does not mention any issue: if it resolves one, write "Closes #N" in the description',
    )
  return { erros: errors, avisos: notices }
}

interface EventRepo {
  full_name: string
}

export const cameFromFork = (base: EventRepo, head: EventRepo | null) => head?.full_name !== base.full_name

function commitsBetween(base: string, head: string): PrCommit[] {
  const p = Bun.spawnSync(['git', 'log', '--format=%H%x1f%an%x1f%P%x1f%B%x1e', `${base}..${head}`])
  if (p.exitCode !== 0) throw new Error(`git log failed: ${p.stderr.toString().slice(0, 300)}`)
  return p.stdout
    .toString()
    .split('\x1e')
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => {
      const [sha = '', author = '', parents = '', message = ''] = r.split('\x1f')
      return { sha, autor: author, pais: parents.split(' ').filter(Boolean).length, mensagem: message.trim() }
    })
}

if (import.meta.main) {
  const path = process.env.GITHUB_EVENT_PATH
  if (!path) {
    console.error('run in the CI of a pull_request (GITHUB_EVENT_PATH missing)')
    process.exit(2)
  }
  const ev = JSON.parse(readFileSync(path, 'utf8')) as {
    pull_request?: {
      title: string
      body: string | null
      user: { login: string }
      base: { sha: string; repo: EventRepo }
      head: { sha: string; repo: EventRepo | null }
    }
  }
  const pr = ev.pull_request
  if (!pr) {
    console.log('not a pull_request: nothing to check')
    process.exit(0)
  }
  const r = check({
    titulo: pr.title,
    corpo: pr.body ?? '',
    autor: pr.user.login,
    deFora: cameFromFork(pr.base.repo, pr.head.repo),
    commits: commitsBetween(pr.base.sha, pr.head.sha),
  })
  for (const a of r.avisos) console.log(`::warning::${a}`)
  for (const e of r.erros) console.log(`::error::${e}`)
  if (r.erros.length) {
    console.log(`\n${r.erros.length} PR rule(s) broken. Fix the title or rewrite the branch commits.`)
    process.exit(1)
  }
  console.log('PR rules up to date.')
}
