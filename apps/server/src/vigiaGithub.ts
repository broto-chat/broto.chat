import { type EventoGithub, leEventoGithub, repoValido } from '@broto/tipos'

const API = 'https://api.github.com'
export const INTERVALO_MIN_MS = 60_000
const RELE_A_BRANCH_PRINCIPAL_A_CADA_MS = 6 * 60 * 60_000

interface EstadoRepo {
  etag: string
  maiorIdVisto: string
  proximaEm: number
  branch: string
  branchEm: number
  ultimoErro: string
  publico: boolean
}

export interface OpcoesVigia {
  busca: typeof fetch
  repos: () => Map<string, Set<string>>
  token: (ws: string) => Promise<string | null>
  entrega: (ws: string, e: EventoGithub) => void
  agora?: () => number
}

const idDeEventoMaior = (a: string, b: string) => (a.length !== b.length ? a.length > b.length : a > b)

export class VigiaGithub {
  private estados = new Map<string, EstadoRepo>()
  private rodando = false

  constructor(private o: OpcoesVigia) {}

  private agora() {
    return this.o.agora ? this.o.agora() : Date.now()
  }

  estado(ws: string, repo: string) {
    const e = this.estados.get(`${ws}|${repo}`)
    return e
      ? { lendo: e.maiorIdVisto !== '' || e.etag !== '', erro: e.ultimoErro, publico: e.publico }
      : null
  }

  async passo() {
    if (this.rodando) return
    this.rodando = true
    try {
      const comRotinaAtiva = new Set<string>()
      for (const [ws, repos] of this.o.repos()) {
        let token: string | null | undefined
        for (const repo of repos) {
          if (!repoValido(repo)) continue
          const k = `${ws}|${repo}`
          comRotinaAtiva.add(k)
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
          if (e.proximaEm > this.agora()) continue
          if (token === undefined) token = await this.o.token(ws).catch(() => null)
          await this.le(ws, repo, e, token)
        }
      }
      for (const k of this.estados.keys()) if (!comRotinaAtiva.has(k)) this.estados.delete(k)
    } finally {
      this.rodando = false
    }
  }

  private cabecalhos(token: string | null, etag = '') {
    return {
      accept: 'application/vnd.github+json',
      'user-agent': 'broto.chat',
      'x-github-api-version': '2022-11-28',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(etag ? { 'if-none-match': etag } : {}),
    }
  }

  private async le(ws: string, repo: string, e: EstadoRepo, token: string | null) {
    const caminho = repo.split('/').map(encodeURIComponent).join('/')
    e.proximaEm = this.agora() + INTERVALO_MIN_MS
    try {
      if (!e.branch || this.agora() - e.branchEm > RELE_A_BRANCH_PRINCIPAL_A_CADA_MS) {
        const r = await this.o.busca(`${API}/repos/${caminho}`, {
          headers: this.cabecalhos(token),
          redirect: 'error',
          signal: AbortSignal.timeout(15_000),
        })
        if (r.ok) {
          const j = (await r.json()) as { default_branch?: unknown; private?: unknown }
          e.publico = j.private === false
          if (typeof j.default_branch === 'string') e.branch = j.default_branch
          e.branchEm = this.agora()
        }
      }
      const r = await this.o.busca(`${API}/repos/${caminho}/events?per_page=50`, {
        headers: this.cabecalhos(token, e.etag),
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
      })
      const pede = Number(r.headers.get('x-poll-interval'))
      if (Number.isFinite(pede) && pede * 1000 > INTERVALO_MIN_MS) e.proximaEm = this.agora() + pede * 1000
      if (r.status === 304) {
        e.ultimoErro = ''
        return
      }
      if (r.status === 404)
        throw new Error(
          token ? 'repositório não encontrado ou sem acesso' : 'repositório privado: conecte o GitHub',
        )
      if (r.status === 403 || r.status === 429) throw new Error('o GitHub limitou as leituras agora')
      if (!r.ok) throw new Error(`o GitHub respondeu ${r.status}`)
      e.etag = r.headers.get('etag') ?? ''
      const lista = (await r.json()) as {
        id?: unknown
        type?: unknown
        payload?: unknown
        repo?: { name?: unknown }
      }[]
      e.ultimoErro = ''
      const itens = (Array.isArray(lista) ? lista : []).filter((x) => typeof x.id === 'string')
      const maiorId = itens.reduce(
        (m, x) => (idDeEventoMaior(String(x.id), m) ? String(x.id) : m),
        e.maiorIdVisto,
      )
      if (!e.maiorIdVisto) {
        e.maiorIdVisto = maiorId || '0'
        return
      }
      const novos = itens.filter((x) => idDeEventoMaior(String(x.id), e.maiorIdVisto)).reverse()
      e.maiorIdVisto = maiorId
      for (const x of novos) {
        const ev = leEventoGithub(
          String(x.type ?? ''),
          x.payload,
          typeof x.repo?.name === 'string' ? x.repo.name : repo,
          e.branch,
        )
        if (ev && ev.repo === repo) this.o.entrega(ws, ev)
      }
    } catch (erro) {
      e.ultimoErro = (erro as Error).message.slice(0, 200)
    }
  }
}
