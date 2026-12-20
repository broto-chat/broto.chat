export const EVENTOS_ROTINA_GITHUB = [
  { id: 'pr.aberto', nome: 'PR aberto' },
  { id: 'pr.pronto', nome: 'PR pronto para revisão' },
  { id: 'pr.juntado', nome: 'PR juntado' },
  { id: 'pr.revisado', nome: 'Revisão enviada num PR' },
  { id: 'issue.aberta', nome: 'Issue aberta' },
  { id: 'issue.etiqueta', nome: 'Etiqueta posta numa issue' },
  { id: 'comentario', nome: 'Comentário em issue ou PR' },
  { id: 'push', nome: 'Push na branch principal' },
] as const

export type EventoRotinaGithub = (typeof EVENTOS_ROTINA_GITHUB)[number]['id']

const IDS = new Set<string>(EVENTOS_ROTINA_GITHUB.map((e) => e.id))
const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/

export const repoValido = (r: string) => REPO.test(r) && !r.endsWith('.git')

export interface FiltroGithub {
  evento: EventoRotinaGithub
  repo: string
}

export function quandoGithub(evento: string, repo = ''): string {
  if (!IDS.has(evento)) throw new Error('evento do GitHub desconhecido')
  const r = repo
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\/+$/, '')
  if (r && !repoValido(r)) throw new Error('repositório inválido: use dono/repo')
  return r ? `github:${evento}@${r.toLowerCase()}` : `github:${evento}`
}

export function leQuandoGithub(quando: string): FiltroGithub | null {
  const m = /^github:([a-z.]+)(?:@(.+))?$/.exec(quando)
  if (!m?.[1] || !IDS.has(m[1])) return null
  const repo = (m[2] ?? '').toLowerCase()
  if (repo && !repoValido(repo)) return null
  return { evento: m[1] as EventoRotinaGithub, repo }
}

export function descreveQuandoGithub(quando: string): string {
  const f = leQuandoGithub(quando)
  if (!f) return 'quando algo acontecer no GitHub'
  const nome = EVENTOS_ROTINA_GITHUB.find((e) => e.id === f.evento)?.nome.toLowerCase() ?? f.evento
  return f.repo ? `quando houver ${nome} em ${f.repo}` : `quando houver ${nome}`
}

export interface EventoGithub {
  evento: EventoRotinaGithub
  repo: string
  chave: string
  resumo: string
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {})
const txt = (v: unknown, max = 300) =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : ''
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const login = (v: unknown) => txt(obj(v).login, 60)

function linhasDe(tipo: 'PR' | 'Issue', x: Obj) {
  const etiquetas = Array.isArray(x.labels)
    ? x.labels
        .map((l) => txt(obj(l).name, 40))
        .filter(Boolean)
        .join(', ')
    : ''
  return [
    `${tipo} #${num(x.number)}: ${txt(x.title, 200)}`,
    `Endereço: ${txt(x.html_url, 300)}`,
    `Autor: ${login(x.user) || 'desconhecido'}`,
    ...(etiquetas ? [`Etiquetas: ${etiquetas}`] : []),
    ...(txt(x.body) ? [`Texto: ${txt(x.body, 1200)}`] : []),
  ]
}

export function leEventoGithub(
  tipo: string,
  payload: unknown,
  repoDoItem = '',
  branchPrincipal = '',
): EventoGithub | null {
  const t = tipo
    .replace(/Event$/, '')
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .toLowerCase()
  const p = obj(payload)
  const acao = txt(p.action, 40)
  const repo = (txt(obj(p.repository).full_name, 140) || repoDoItem).toLowerCase()
  if (!repoValido(repo)) return null
  const quem = login(p.sender)
  const fim = (evento: EventoRotinaGithub, chave: string, linhas: string[]): EventoGithub => ({
    evento,
    repo,
    chave: `${evento}:${repo}:${chave}`,
    resumo: [
      `Evento: ${EVENTOS_ROTINA_GITHUB.find((e) => e.id === evento)?.nome}`,
      `Repositório: ${repo}`,
      ...linhas,
    ]
      .join('\n')
      .slice(0, 4000),
  })

  if (t === 'pull_request') {
    const pr = obj(p.pull_request)
    const n = num(pr.number) || num(p.number)
    if (!n) return null
    if (acao === 'opened') return fim('pr.aberto', `${n}`, linhasDe('PR', pr))
    if (acao === 'ready_for_review') return fim('pr.pronto', `${n}`, linhasDe('PR', pr))
    if (acao === 'closed' && (pr.merged === true || typeof pr.merged_at === 'string'))
      return fim('pr.juntado', `${n}`, [...linhasDe('PR', pr), ...(quem ? [`Juntado por: ${quem}`] : [])])
    return null
  }
  if (t === 'pull_request_review' && acao === 'submitted') {
    const r = obj(p.review)
    const pr = obj(p.pull_request)
    const id = num(r.id)
    if (!id) return null
    return fim('pr.revisado', `${id}`, [
      ...linhasDe('PR', pr).slice(0, 2),
      `Revisão de ${login(r.user) || 'alguém'}: ${txt(r.state, 40) || 'comentário'}`,
      ...(txt(r.body) ? [`Texto: ${txt(r.body, 1200)}`] : []),
    ])
  }
  if (t === 'issues') {
    const i = obj(p.issue)
    const n = num(i.number)
    if (!n) return null
    if (acao === 'opened') return fim('issue.aberta', `${n}`, linhasDe('Issue', i))
    if (acao === 'labeled') {
      const nome = txt(obj(p.label).name, 60)
      if (!nome) return null
      return fim('issue.etiqueta', `${n}:${nome.toLowerCase()}`, [
        ...linhasDe('Issue', i),
        `Etiqueta posta: ${nome}`,
      ])
    }
    return null
  }
  if (t === 'issue_comment' && acao === 'created') {
    const c = obj(p.comment)
    const i = obj(p.issue)
    const id = num(c.id)
    if (!id) return null
    const tipoAlvo = obj(i.pull_request).url ? 'PR' : 'Issue'
    return fim('comentario', `${id}`, [
      ...linhasDe(tipoAlvo, i).slice(0, 2),
      `Comentário de ${login(c.user) || 'alguém'}: ${txt(c.body, 1500)}`,
      `Endereço do comentário: ${txt(c.html_url, 300)}`,
    ])
  }
  if (t === 'push') {
    const ref = txt(p.ref, 200)
    const principal = branchPrincipal || txt(obj(p.repository).default_branch, 100)
    if (!principal || ref !== `refs/heads/${principal}`) return null
    const depois = txt(p.head, 64) || txt(p.after, 64)
    if (!/^[0-9a-f]{7,64}$/.test(depois)) return null
    const commits = Array.isArray(p.commits) ? p.commits : []
    return fim('push', depois, [
      `Branch: ${principal}`,
      `Commit: ${depois}`,
      ...(quem || login(p.pusher) ? [`Por: ${quem || txt(obj(p.pusher).name, 60)}`] : []),
      ...commits.slice(0, 10).map((c) => `- ${txt(obj(c).message, 160)}`),
    ])
  }
  return null
}

export const casaComRotina = (f: FiltroGithub, e: EventoGithub) =>
  f.evento === e.evento && (!f.repo || f.repo === e.repo)
