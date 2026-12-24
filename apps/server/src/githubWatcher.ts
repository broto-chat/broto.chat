import { type GithubEvent, leEventoGithub, validRepo } from '@broto/types'

const API = 'https://api.github.com'
export const MIN_INTERVAL_MS = 60_000
const REREAD_MAIN_BRANCH_EVERY_MS = 6 * 60 * 60_000

interface RepoState {
  etag: string
  maiorIdVisto: string
  proximaEm: number
  branch: string
  branchEm: number
  ultimoErro: string
  publico: boolean
}

export interface WatcherOptions {
  busca: typeof fetch
  repos: () => Map<string, Set<string>>
  token: (ws: string) => Promise<string | null>
  entrega: (ws: string, e: GithubEvent) => void
  agora?: () => number
}

const largestEventId = (a: string, b: string) => (a.length !== b.length ? a.length > b.length : a > b)

export class GithubWatcher {
  private estados = new Map<string, RepoState>()
  private rodando = false

  constructor(private o: WatcherOptions) {}

  private now() {
    return this.o.agora ? this.o.agora() : Date.now()
  }

  state(ws: string, repo: string) {
    const e = this.estados.get(`${ws}|${repo}`)
    return e
      ? { lendo: e.maiorIdVisto !== '' || e.etag !== '', erro: e.ultimoErro, publico: e.publico }
      : null
  }

  async step() {
    if (this.rodando) return
    this.rodando = true
    try {
      const withActiveRoutine = new Set<string>()
      for (const [ws, repos] of this.o.repos()) {
        let token: string | null | undefined
        for (const repo of repos) {
          if (!validRepo(repo)) continue
          const k = `${ws}|${repo}`
          withActiveRoutine.add(k)
          const e = this.estados.get(k) ?? {
            etag: '',
            maiorIdVisto: '',
            proximaEm: 0,
            branch: '',
            branchEm: 0,
            ultimoErro: '',
            publico: false,
          }
          this.estados.set(k, e)
          if (e.proximaEm > this.now()) continue
          if (token === undefined) token = await this.o.token(ws).catch(() => null)
          await this.read(ws, repo, e, token)
        }
      }
      for (const k of this.estados.keys()) if (!withActiveRoutine.has(k)) this.estados.delete(k)
    } finally {
      this.rodando = false
    }
  }

  private headers(token: string | null, etag = '') {
    return {
      accept: 'application/vnd.github+json',
      'user-agent': 'broto.chat',
      'x-github-api-version': '2022-11-28',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(etag ? { 'if-none-match': etag } : {}),
    }
  }

  private async read(ws: string, repo: string, e: RepoState, token: string | null) {
    const path = repo.split('/').map(encodeURIComponent).join('/')
    e.proximaEm = this.now() + MIN_INTERVAL_MS
    try {
      if (!e.branch || this.now() - e.branchEm > REREAD_MAIN_BRANCH_EVERY_MS) {
        const r = await this.o.busca(`${API}/repos/${path}`, {
          headers: this.headers(token),
          redirect: 'error',
          signal: AbortSignal.timeout(15_000),
        })
        if (r.ok) {
          const j = (await r.json()) as { default_branch?: unknown; private?: unknown }
          e.publico = j.private === false
          if (typeof j.default_branch === 'string') e.branch = j.default_branch
          e.branchEm = this.now()
        }
      }
      const r = await this.o.busca(`${API}/repos/${path}/events?per_page=50`, {
        headers: this.headers(token, e.etag),
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
      })
      const request = Number(r.headers.get('x-poll-interval'))
      if (Number.isFinite(request) && request * 1000 > MIN_INTERVAL_MS)
        e.proximaEm = this.now() + request * 1000
      if (r.status === 304) {
        e.ultimoErro = ''
        return
      }
      if (r.status === 404)
        throw new Error(token ? 'repository not found or no access' : 'private repository: connect GitHub')
      if (r.status === 403 || r.status === 429) throw new Error('GitHub is limiting reads right now')
      if (!r.ok) throw new Error(`o GitHub respondeu ${r.status}`)
      e.etag = r.headers.get('etag') ?? ''
      const list = (await r.json()) as {
        id?: unknown
        type?: unknown
        payload?: unknown
        repo?: { name?: unknown }
      }[]
      e.ultimoErro = ''
      const items = (Array.isArray(list) ? list : []).filter((x) => typeof x.id === 'string')
      const largestId = items.reduce(
        (m, x) => (largestEventId(String(x.id), m) ? String(x.id) : m),
        e.maiorIdVisto,
      )
      if (!e.maiorIdVisto) {
        e.maiorIdVisto = largestId || '0'
        return
      }
      const fresh = items.filter((x) => largestEventId(String(x.id), e.maiorIdVisto)).reverse()
      e.maiorIdVisto = largestId
      for (const x of fresh) {
        const ev = leEventoGithub(
          String(x.type ?? ''),
          x.payload,
          typeof x.repo?.name === 'string' ? x.repo.name : repo,
          e.branch,
        )
        if (ev && ev.repo === repo) this.o.entrega(ws, ev)
      }
    } catch (error) {
      e.ultimoErro = (error as Error).message.slice(0, 200)
    }
  }
}
