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

export function confereCommit(c: CommitDoPr): string[] {
  const ehMerge = c.pais > 1
  if (ehMerge || ROBOS.test(c.autor)) return []
  const curto = c.sha.slice(0, 7)
  const titulo = c.mensagem.split('\n')[0]?.trim() ?? ''
  const erros: string[] = []
  if (!noFormato(titulo))
    erros.push(`${curto} "${titulo.slice(0, 80)}": o título do commit precisa ser tipo(escopo): o que mudou`)
  const co = coautores(c.mensagem)
  if (!co.some((x) => /^claude\b/i.test(x)))
    erros.push(`${curto}: falta Co-Authored-By: Claude ... no fim da mensagem`)
  for (const x of co.filter((x) => !/^claude\b/i.test(x)))
    erros.push(`${curto}: coautor "${(x.split('<')[0] ?? '').trim()}" não vale; o único coautor é o Claude`)
  return erros
}

export interface PrParaConferir {
  titulo: string
  corpo: string
  autor: string
  commits: CommitDoPr[]
}

export function confere(pr: PrParaConferir): { erros: string[]; avisos: string[] } {
  const erros: string[] = []
  const avisos: string[] = []
  const robo = ROBOS.test(pr.autor)
  if (!robo && !noFormato(pr.titulo))
    erros.push(`título do PR "${pr.titulo.slice(0, 80)}": precisa ser tipo(escopo): o que mudou`)
  if (TRAVESSAO.test(pr.titulo))
    erros.push('título do PR com travessão: troque por dois-pontos, vírgula ou ponto')
  for (const c of pr.commits) erros.push(...confereCommit(c))
  if (!robo && !/#\d+|issues\/\d+/.test(pr.corpo))
    avisos.push('o PR não cita nenhuma issue: se ele resolve uma, escreva "Fecha #N" na descrição')
  return { erros, avisos }
}

function commitsEntre(base: string, cabeca: string): CommitDoPr[] {
  const p = Bun.spawnSync(['git', 'log', '--format=%H%x1f%an%x1f%P%x1f%B%x1e', `${base}..${cabeca}`])
  if (p.exitCode !== 0) throw new Error(`git log falhou: ${p.stderr.toString().slice(0, 300)}`)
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
    console.error('rode no CI de um pull_request (falta GITHUB_EVENT_PATH)')
    process.exit(2)
  }
  const ev = JSON.parse(readFileSync(caminho, 'utf8')) as {
    pull_request?: {
      title: string
      body: string | null
      user: { login: string }
      base: { sha: string }
      head: { sha: string }
    }
  }
  const pr = ev.pull_request
  if (!pr) {
    console.log('não é um pull_request: nada a conferir')
    process.exit(0)
  }
  const r = confere({
    titulo: pr.title,
    corpo: pr.body ?? '',
    autor: pr.user.login,
    commits: commitsEntre(pr.base.sha, pr.head.sha),
  })
  for (const a of r.avisos) console.log(`::warning::${a}`)
  for (const e of r.erros) console.log(`::error::${e}`)
  if (r.erros.length) {
    console.log(
      `\n${r.erros.length} regra(s) do PR quebrada(s). Corrija o título ou reescreva os commits do ramo.`,
    )
    process.exit(1)
  }
  console.log('Regras do PR em dia.')
}
