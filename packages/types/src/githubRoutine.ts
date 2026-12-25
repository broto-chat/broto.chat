import { screenLocale, translate } from './i18n'
import { withTexts } from './lazyTexts'
export const GITHUB_ROUTINE_EVENTS = [
  withTexts({ id: 'pr.aberto' } as const, { nome: 'github.event.prOpened' }),
  withTexts({ id: 'pr.pronto' } as const, { nome: 'github.event.prReady' }),
  withTexts({ id: 'pr.juntado' } as const, { nome: 'github.event.prMerged' }),
  withTexts({ id: 'pr.revisado' } as const, { nome: 'github.event.prReviewed' }),
  withTexts({ id: 'issue.aberta' } as const, { nome: 'github.event.issueOpened' }),
  withTexts({ id: 'issue.etiqueta' } as const, { nome: 'github.event.issueLabeled' }),
  withTexts({ id: 'comentario' } as const, { nome: 'github.event.comment' }),
  withTexts({ id: 'push' } as const, { nome: 'github.event.push' }),
] as const

export type GithubRoutineEvent = (typeof GITHUB_ROUTINE_EVENTS)[number]['id']

const IDS = new Set<string>(GITHUB_ROUTINE_EVENTS.map((e) => e.id))
const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/

export const validRepo = (r: string) => REPO.test(r) && !r.endsWith('.git')

export interface GithubFilter {
  evento: GithubRoutineEvent
  repo: string
}

const withoutTrailingSlashes = (text: string) => {
  let end = text.length
  while (end > 0 && text[end - 1] === '/') end--
  return text.slice(0, end)
}

export function githubWhen(event: string, repo = ''): string {
  if (!IDS.has(event)) throw new Error('unknown GitHub event')
  const r = withoutTrailingSlashes(repo.trim().replace(/^https?:\/\/github\.com\//i, ''))
  if (r && !validRepo(r)) throw new Error('invalid repository: use owner/repo')
  return r ? `github:${event}@${r.toLowerCase()}` : `github:${event}`
}

export function readGithubWhen(when: string): GithubFilter | null {
  const m = /^github:([a-z.]+)(?:@(.+))?$/.exec(when)
  if (!m?.[1] || !IDS.has(m[1])) return null
  const repo = (m[2] ?? '').toLowerCase()
  if (repo && !validRepo(repo)) return null
  return { evento: m[1] as GithubRoutineEvent, repo }
}

export function describeGithubWhen(when: string): string {
  const f = readGithubWhen(when)
  if (!f) return translate('github.whenAny')
  const raw = GITHUB_ROUTINE_EVENTS.find((e) => e.id === f.evento)?.nome ?? f.evento
  const event =
    screenLocale() === 'pt-BR' && !/^[A-Z]{2}/.test(raw) ? raw[0]?.toLowerCase() + raw.slice(1) : raw
  return f.repo
    ? translate('github.whenRepo', { event: event, repo: f.repo })
    : translate('github.when', { event: event })
}

export interface GithubEvent {
  evento: GithubRoutineEvent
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

function linesOf(type: 'PR' | 'Issue', x: Obj) {
  const labels = Array.isArray(x.labels)
    ? x.labels
        .map((l) => txt(obj(l).name, 40))
        .filter(Boolean)
        .join(', ')
    : ''
  return [
    `${type} #${num(x.number)}: ${txt(x.title, 200)}`,
    `URL: ${txt(x.html_url, 300)}`,
    `Author: ${login(x.user) || 'unknown'}`,
    ...(labels ? [`Labels: ${labels}`] : []),
    ...(txt(x.body) ? [`Text: ${txt(x.body, 1200)}`] : []),
  ]
}

export function leEventoGithub(
  type: string,
  payload: unknown,
  itemRepo = '',
  mainBranch = '',
): GithubEvent | null {
  const t = type
    .replace(/Event$/, '')
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .toLowerCase()
  const p = obj(payload)
  const action = txt(p.action, 40)
  const repo = (txt(obj(p.repository).full_name, 140) || itemRepo).toLowerCase()
  if (!validRepo(repo)) return null
  const who = login(p.sender)
  const end = (event: GithubRoutineEvent, key: string, lines: string[]): GithubEvent => ({
    evento: event,
    repo,
    chave: `${event}:${repo}:${key}`,
    resumo: [`Event: ${event}`, `Repository: ${repo}`, ...lines].join('\n').slice(0, 4000),
  })

  if (t === 'pull_request') {
    const pr = obj(p.pull_request)
    const n = num(pr.number) || num(p.number)
    if (!n) return null
    if (action === 'opened') return end('pr.aberto', `${n}`, linesOf('PR', pr))
    if (action === 'ready_for_review') return end('pr.pronto', `${n}`, linesOf('PR', pr))
    if (action === 'closed' && (pr.merged === true || typeof pr.merged_at === 'string'))
      return end('pr.juntado', `${n}`, [...linesOf('PR', pr), ...(who ? [`Merged by: ${who}`] : [])])
    return null
  }
  if (t === 'pull_request_review' && action === 'submitted') {
    const r = obj(p.review)
    const pr = obj(p.pull_request)
    const id = num(r.id)
    if (!id) return null
    return end('pr.revisado', `${id}`, [
      ...linesOf('PR', pr).slice(0, 2),
      `Review by ${login(r.user) || 'someone'}: ${txt(r.state, 40) || 'comment'}`,
      ...(txt(r.body) ? [`Text: ${txt(r.body, 1200)}`] : []),
    ])
  }
  if (t === 'issues') {
    const i = obj(p.issue)
    const n = num(i.number)
    if (!n) return null
    if (action === 'opened') return end('issue.aberta', `${n}`, linesOf('Issue', i))
    if (action === 'labeled') {
      const name = txt(obj(p.label).name, 60)
      if (!name) return null
      return end('issue.etiqueta', `${n}:${name.toLowerCase()}`, [
        ...linesOf('Issue', i),
        `Label added: ${name}`,
      ])
    }
    return null
  }
  if (t === 'issue_comment' && action === 'created') {
    const c = obj(p.comment)
    const i = obj(p.issue)
    const id = num(c.id)
    if (!id) return null
    const targetType = obj(i.pull_request).url ? 'PR' : 'Issue'
    return end('comentario', `${id}`, [
      ...linesOf(targetType, i).slice(0, 2),
      `Comment by ${login(c.user) || 'someone'}: ${txt(c.body, 1500)}`,
      `Comment URL: ${txt(c.html_url, 300)}`,
    ])
  }
  if (t === 'push') {
    const ref = txt(p.ref, 200)
    const main = mainBranch || txt(obj(p.repository).default_branch, 100)
    if (!main || ref !== `refs/heads/${main}`) return null
    const after = txt(p.head, 64) || txt(p.after, 64)
    if (!/^[0-9a-f]{7,64}$/.test(after)) return null
    const commits = Array.isArray(p.commits) ? p.commits : []
    return end('push', after, [
      `Branch: ${main}`,
      `Commit: ${after}`,
      ...(who || login(p.pusher) ? [`By: ${who || txt(obj(p.pusher).name, 60)}`] : []),
      ...commits.slice(0, 10).map((c) => `- ${txt(obj(c).message, 160)}`),
    ])
  }
  return null
}

export const matchWithRoutine = (f: GithubFilter, e: GithubEvent) =>
  f.evento === e.evento && (!f.repo || f.repo === e.repo)
