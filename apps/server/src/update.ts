import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Db } from '@broto/db'
import type { InstallationMode, ServerNews as Novidade, UpdateResult, UpdateState } from '@broto/types'
import { Failure } from './failure'
import { compareVersion } from './health'

export type { InstallationMode as ModoInstalacao, UpdateState as EstadoAtualizacao }

export const REPO = 'broto-chat/broto.chat'
export const UPDATER_UNIT = '/etc/systemd/system/broto-chat-atualiza.path'
export const VPS_COMMAND = `curl -fsSL https://raw.githubusercontent.com/${REPO}/main/instalar.sh | sudo sh -s -- --atualizar`
export const DOCKER_COMMAND = 'git pull && docker compose up -d --build'

const HOUR = 3_600_000
export const INTERVAL_SEARCH = 6 * HOUR
const REQUEST_WITHOUT_RESULT_EXPIRES = 20 * 60_000
const TAG = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)$/

interface Saved {
  nova: Novidade | null
  procurouEm: number | null
  erro: string | null
  automatica: boolean
  pedidoEm: number | null
  recusada: string | null
}

const DEFAULT: Saved = {
  nova: null,
  procurouEm: null,
  erro: null,
  automatica: true,
  pedidoEm: null,
  recusada: null,
}

interface Release {
  tag_name?: unknown
  body?: unknown
  html_url?: unknown
  published_at?: unknown
  draft?: unknown
  prerelease?: unknown
  assets?: { name?: unknown }[]
}

export function newsOf(r: Release, current: string, requirePackage: boolean): Novidade | null {
  if (r.draft === true || typeof r.tag_name !== 'string') return null
  const version = TAG.exec(r.tag_name)?.[1]
  if (!version || compareVersion(version, current) <= 0) return null
  if (requirePackage) {
    const names = (r.assets ?? []).map((a) => (typeof a.name === 'string' ? a.name : ''))
    if (!names.some((n) => n.startsWith('broto-servidor-linux-'))) return null
    if (!names.includes('SHA256SUMS')) return null
  }
  const address =
    typeof r.html_url === 'string' && r.html_url.startsWith(`https://github.com/${REPO}/`)
      ? r.html_url
      : `https://github.com/${REPO}/releases/tag/v${version}`
  const publicada = typeof r.published_at === 'string' ? Date.parse(r.published_at) : Number.NaN
  return {
    versao: version,
    notas: typeof r.body === 'string' ? r.body.slice(0, 4000) : '',
    endereco: address,
    publicadaEm: Number.isFinite(publicada) ? publicada : null,
  }
}

export async function searchNews(
  search: typeof fetch,
  channel: string,
  current: string,
  requirePackage: boolean,
): Promise<Novidade | null> {
  const url =
    channel === 'beta'
      ? `https://api.github.com/repos/${REPO}/releases?per_page=10`
      : `https://api.github.com/repos/${REPO}/releases/latest`
  const r = await search(url, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'broto.chat' },
    signal: AbortSignal.timeout(15_000),
  })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`o GitHub respondeu ${r.status}`)
  const j = (await r.json()) as Release | Release[]
  const list = Array.isArray(j) ? j : [j]
  for (const rel of list) {
    if (channel !== 'beta' && rel.prerelease === true) continue
    const n = newsOf(rel, current, requirePackage)
    if (n) return n
    const reachedCurrentOrOlder =
      typeof rel.tag_name === 'string' && TAG.test(rel.tag_name) && rel.draft !== true
    if (reachedCurrentOrOlder) break
  }
  return null
}

export interface UpdaterOptions {
  db: Db
  dataDir: string
  versao: string
  canal: string
  modo: InstallationMode
  busca: typeof fetch
  agora?: () => number
  hora?: () => number
  existe?: (path: string) => boolean
  log?: (text: string) => void
}

export class Updater {
  private readonly agora: () => number
  private readonly hora: () => number
  private readonly existe: (c: string) => boolean
  private procurando: Promise<unknown> | null = null

  constructor(private readonly o: UpdaterOptions) {
    this.agora = o.agora ?? Date.now
    this.hora = o.hora ?? (() => new Date().getHours())
    this.existe = o.existe ?? existsSync
  }

  get pedido() {
    return join(this.o.dataDir, 'atualizar.pedido')
  }

  get arquivoResultado() {
    return join(this.o.dataDir, 'atualizar.resultado')
  }

  private saved(): Saved {
    return { ...DEFAULT, ...(this.o.db.serverState<Partial<Saved>>('atualizacao')?.valor ?? {}) }
  }

  private save(change: Partial<Saved>) {
    this.o.db.setServerState('atualizacao', { ...this.saved(), ...change }, this.agora())
  }

  get podeAplicar() {
    return this.o.modo === 'vps' && this.existe(UPDATER_UNIT)
  }

  private requestResultAfter(g: Saved): UpdateResult | null {
    try {
      const j = JSON.parse(readFileSync(this.arquivoResultado, 'utf8')) as Record<string, unknown>
      const at = typeof j.em === 'number' ? j.em * (j.em < 1e12 ? 1000 : 1) : 0
      if (!g.pedidoEm || at < g.pedidoEm - 60_000) return null
      return {
        ok: j.ok === true,
        versao: typeof j.versao === 'string' ? j.versao.slice(0, 40) : null,
        erro: typeof j.erro === 'string' ? j.erro.slice(0, 300) : null,
        em: at,
      }
    } catch {
      return null
    }
  }

  state(): UpdateState {
    const g = this.saved()
    const result = this.requestResultAfter(g)
    const aliveRequest =
      !!g.pedidoEm &&
      !result &&
      this.agora() - g.pedidoEm < REQUEST_WITHOUT_RESULT_EXPIRES &&
      this.o.modo === 'vps'
    const fresh = g.nova && compareVersion(g.nova.versao, this.o.versao) > 0 ? g.nova : null
    return {
      modo: this.o.modo,
      atual: this.o.versao,
      nova: fresh,
      procurouEm: g.procurouEm,
      erro: g.erro,
      automatica: g.automatica,
      podeAplicar: this.podeAplicar,
      comando:
        this.o.modo === 'docker'
          ? DOCKER_COMMAND
          : this.o.modo === 'vps' && !this.podeAplicar
            ? VPS_COMMAND
            : null,
      atualizandoDesde: aliveRequest ? g.pedidoEm : null,
      resultado: g.pedidoEm && !aliveRequest ? result : null,
    }
  }

  async lookup(): Promise<UpdateState> {
    if (this.o.modo === 'nenhum') return this.state()
    if (!this.procurando)
      this.procurando = searchNews(this.o.busca, this.o.canal, this.o.versao, this.o.modo === 'vps')
        .then((fresh) => this.save({ nova: fresh, procurouEm: this.agora(), erro: null }))
        .catch((e) => this.save({ procurouEm: this.agora(), erro: (e as Error).message.slice(0, 200) }))
        .finally(() => {
          this.procurando = null
        })
    await this.procurando
    return this.state()
  }

  changeAutomatic(automatic: boolean) {
    this.save({ automatica: automatic })
    return this.state()
  }

  request(): UpdateState {
    const e = this.state()
    if (!e.podeAplicar)
      throw new Failure('This server does not update from the button. Run the command on the server.')
    if (!e.nova) throw new Failure('There is no new version to install.')
    if (e.atualizandoDesde) return e
    const tmp = `${this.pedido}.tmp`
    writeFileSync(tmp, `${JSON.stringify({ em: this.agora() })}\n`, { mode: 0o600 })
    renameSync(tmp, this.pedido)
    this.save({ pedidoEm: this.agora() })
    this.o.log?.(`update requested for ${e.nova.versao}`)
    return this.state()
  }

  async tick() {
    if (this.o.modo === 'nenhum') return
    const g = this.saved()
    const r = this.requestResultAfter(g)
    if (r && !r.ok && g.nova && g.recusada !== g.nova.versao) this.save({ recusada: g.nova.versao })
    if (!g.procurouEm || this.agora() - g.procurouEm >= INTERVAL_SEARCH) await this.lookup()
    const e = this.state()
    const declined = this.saved().recusada
    if (
      e.automatica &&
      e.podeAplicar &&
      e.nova &&
      !e.atualizandoDesde &&
      e.nova.versao !== declined &&
      this.hora() === 4 &&
      this.o.db.working() === 0 &&
      !(e.resultado && !e.resultado.ok && this.agora() - e.resultado.em < 20 * HOUR)
    ) {
      this.request()
    }
  }

  clearOldRequest() {
    try {
      if (this.agora() - statSync(this.pedido).mtimeMs > REQUEST_WITHOUT_RESULT_EXPIRES)
        rmSync(this.pedido, { force: true })
    } catch {}
  }
}
