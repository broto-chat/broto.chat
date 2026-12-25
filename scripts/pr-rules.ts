import { readFileSync } from 'node:fs'

export interface CommitDoPr {
  sha: string
  autor: string
  mensagem: string
  pais: number
}

const TIPOS = ['feat', 'fix', 'chore', 'docs', 'test', 'refactor', 'ci', 'perf', 'build', 'style', 'revert']
const FORMATO = new RegExp(`^(${TIPOS.join('|')})(\\([\\p{L}\\p{N}._/,-]+\\))?!?: \\S`, 'u')
const ROBOS = /\[bot\]$|^app\/|^dependabot|^github-actions/i
const TRAVESSAO = /[—–]/

export const noFormato = (linha: string) => FORMATO.test(linha)

export function coautores(mensagem: string): string[] {
  return mensagem
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^co-authored-by:/i.test(l))
    .map((l) => l.slice(l.indexOf(':') + 1).trim())
}

export function confereCommit(c: CommitDoPr, deFora = false): string[] {
  const ehMerge = c.pais > 1
  if (ehMerge || ROBOS.test(c.autor)) return []
  const curto = c.sha.slice(0, 7)
  const titulo = c.mensagem.split('\n')[0]?.trim() ?? ''
  const erros: string[] = []
  if (!noFormato(titulo))
    erros.push(`${curto} "${titulo.slice(0, 80)}": the commit title must be type(scope): what changed`)
  const co = coautores(c.mensagem)
  if (!deFora && !co.some((x) => /^claude\b/i.test(x)))
    erros.push(`${curto}: missing Co-Authored-By: Claude ... at the end of the message`)
  for (const x of co.filter((x) => !/^claude\b/i.test(x)))
    erros.push(
      `${curto}: co-author "${(x.split('<')[0] ?? '').trim()}" is not valid; the only co-author is Claude`,
    )
  return erros
}

export interface PrParaConferir {
  titulo: string
  corpo: string
  autor: string
  deFora: boolean
  commits: CommitDoPr[]
}

export function confere(pr: PrParaConferir): { erros: string[]; avisos: string[] } {
  const erros: string[] = []
  const avisos: string[] = []
  const robo = ROBOS.test(pr.autor)
  if (!robo && !noFormato(pr.titulo))
    erros.push(`PR title "${pr.titulo.slice(0, 80)}": must be type(scope): what changed`)
  if (TRAVESSAO.test(pr.titulo)) erros.push('PR title with a dash: replace it with a colon, comma or period')
  for (const c of pr.commits) erros.push(...confereCommit(c, pr.deFora))
  if (!robo && !/#\d+|issues\/\d+/.test(pr.corpo))
    avisos.push('the PR does not mention any issue: if it resolves one, write "Closes #N" in the description')
  return { erros, avisos }
}

interface RepoDoEvento {
  full_name: string
}

export const veioDeFork = (base: RepoDoEvento, cabeca: RepoDoEvento | null) =>
  cabeca?.full_name !== base.full_name

function commitsEntre(base: string, cabeca: string): CommitDoPr[] {
  const p = Bun.spawnSync(['git', 'log', '--format=%H%x1f%an%x1f%P%x1f%B%x1e', `${base}..${cabeca}`])
  if (p.exitCode !== 0) throw new Error(`git log failed: ${p.stderr.toString().slice(0, 300)}`)
  return p.stdout
    .toString()
    .split('\x1e')
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => {
      const [sha = '', autor = '', pais = '', mensagem = ''] = r.split('\x1f')
      return { sha, autor, pais: pais.split(' ').filter(Boolean).length, mensagem: mensagem.trim() }
    })
}

if (import.meta.main) {
  const caminho = process.env.GITHUB_EVENT_PATH
  if (!caminho) {
    console.error('run in the CI of a pull_request (GITHUB_EVENT_PATH missing)')
    process.exit(2)
  }
  const ev = JSON.parse(readFileSync(caminho, 'utf8')) as {
    pull_request?: {
      title: string
      body: string | null
      user: { login: string }
      base: { sha: string; repo: RepoDoEvento }
      head: { sha: string; repo: RepoDoEvento | null }
    }
  }
  const pr = ev.pull_request
  if (!pr) {
    console.log('not a pull_request: nothing to check')
    process.exit(0)
  }
  const r = confere({
    titulo: pr.title,
    corpo: pr.body ?? '',
    autor: pr.user.login,
    deFora: veioDeFork(pr.base.repo, pr.head.repo),
    commits: commitsEntre(pr.base.sha, pr.head.sha),
  })
  for (const a of r.avisos) console.log(`::warning::${a}`)
  for (const e of r.erros) console.log(`::error::${e}`)
  if (r.erros.length) {
    console.log(`\n${r.erros.length} PR rule(s) broken. Fix the title or rewrite the branch commits.`)
    process.exit(1)
  }
  console.log('PR rules up to date.')
}
