import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Banco } from '@broto/db'
import type {
  EstadoAtualizacao,
  ModoInstalacao,
  NovidadeServidor as Novidade,
  ResultadoAtualizacao,
} from '@broto/tipos'
import { Falha } from './falha'
import { comparaVersao } from './saude'

export type { EstadoAtualizacao, ModoInstalacao }

export const REPO = 'broto-chat/broto-chat'
export const UNIDADE_ATUALIZADOR = '/etc/systemd/system/broto-chat-atualiza.path'
export const COMANDO_VPS = `curl -fsSL https://raw.githubusercontent.com/${REPO}/main/instalar.sh | sudo sh -s -- --atualizar`
export const COMANDO_DOCKER = 'git pull && docker compose up -d --build'

const HORA = 3_600_000
export const INTERVALO_PROCURA = 6 * HORA
const PEDIDO_SEM_RESULTADO_VENCE = 20 * 60_000
const TAG = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)$/

interface Guardado {
  nova: Novidade | null
  procurouEm: number | null
  erro: string | null
  automatica: boolean
  pedidoEm: number | null
  recusada: string | null
}

const PADRAO: Guardado = {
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

export function novidadeDe(r: Release, atual: string, exigePacote: boolean): Novidade | null {
  if (r.draft === true || typeof r.tag_name !== 'string') return null
  const versao = TAG.exec(r.tag_name)?.[1]
  if (!versao || comparaVersao(versao, atual) <= 0) return null
  if (exigePacote) {
    const nomes = (r.assets ?? []).map((a) => (typeof a.name === 'string' ? a.name : ''))
    if (!nomes.some((n) => n.startsWith('broto-servidor-linux-'))) return null
    if (!nomes.includes('SHA256SUMS')) return null
  }
  const endereco =
    typeof r.html_url === 'string' && r.html_url.startsWith(`https://github.com/${REPO}/`)
      ? r.html_url
      : `https://github.com/${REPO}/releases/tag/v${versao}`
  const publicada = typeof r.published_at === 'string' ? Date.parse(r.published_at) : Number.NaN
  return {
    versao,
    notas: typeof r.body === 'string' ? r.body.slice(0, 4000) : '',
    endereco,
    publicadaEm: Number.isFinite(publicada) ? publicada : null,
  }
}

export async function procuraNovidade(
  busca: typeof fetch,
  canal: string,
  atual: string,
  exigePacote: boolean,
): Promise<Novidade | null> {
  const url =
    canal === 'beta'
      ? `https://api.github.com/repos/${REPO}/releases?per_page=10`
      : `https://api.github.com/repos/${REPO}/releases/latest`
  const r = await busca(url, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'broto.chat' },
    signal: AbortSignal.timeout(15_000),
  })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`o GitHub respondeu ${r.status}`)
  const j = (await r.json()) as Release | Release[]
  const lista = Array.isArray(j) ? j : [j]
  for (const rel of lista) {
    if (canal !== 'beta' && rel.prerelease === true) continue
    const n = novidadeDe(rel, atual, exigePacote)
    if (n) return n
    const chegouNaAtualOuMaisVelha =
      typeof rel.tag_name === 'string' && TAG.test(rel.tag_name) && rel.draft !== true
    if (chegouNaAtualOuMaisVelha) break
  }
  return null
}

export interface OpcoesAtualizador {
  db: Banco
  dataDir: string
  versao: string
  canal: string
  modo: ModoInstalacao
  busca: typeof fetch
  agora?: () => number
  hora?: () => number
  existe?: (caminho: string) => boolean
  log?: (texto: string) => void
}

export class Atualizador {
  private readonly agora: () => number
  private readonly hora: () => number
  private readonly existe: (c: string) => boolean
  private procurando: Promise<unknown> | null = null

  constructor(private readonly o: OpcoesAtualizador) {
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

  private guardado(): Guardado {
    return { ...PADRAO, ...(this.o.db.estadoServidor<Partial<Guardado>>('atualizacao')?.valor ?? {}) }
  }

  private guarda(muda: Partial<Guardado>) {
    this.o.db.defineEstadoServidor('atualizacao', { ...this.guardado(), ...muda }, this.agora())
  }

  get podeAplicar() {
    return this.o.modo === 'vps' && this.existe(UNIDADE_ATUALIZADOR)
  }

  private resultadoDepoisDoPedido(g: Guardado): ResultadoAtualizacao | null {
    try {
      const j = JSON.parse(readFileSync(this.arquivoResultado, 'utf8')) as Record<string, unknown>
      const em = typeof j.em === 'number' ? j.em * (j.em < 1e12 ? 1000 : 1) : 0
      if (!g.pedidoEm || em < g.pedidoEm - 60_000) return null
      return {
        ok: j.ok === true,
        versao: typeof j.versao === 'string' ? j.versao.slice(0, 40) : null,
        erro: typeof j.erro === 'string' ? j.erro.slice(0, 300) : null,
        em,
      }
    } catch {
      return null
    }
  }

  estado(): EstadoAtualizacao {
    const g = this.guardado()
    const resultado = this.resultadoDepoisDoPedido(g)
    const pedidoVivo =
      !!g.pedidoEm &&
      !resultado &&
      this.agora() - g.pedidoEm < PEDIDO_SEM_RESULTADO_VENCE &&
      this.o.modo === 'vps'
    const nova = g.nova && comparaVersao(g.nova.versao, this.o.versao) > 0 ? g.nova : null
    return {
      modo: this.o.modo,
      atual: this.o.versao,
      nova,
      procurouEm: g.procurouEm,
      erro: g.erro,
      automatica: g.automatica,
      podeAplicar: this.podeAplicar,
      comando:
        this.o.modo === 'docker'
          ? COMANDO_DOCKER
          : this.o.modo === 'vps' && !this.podeAplicar
            ? COMANDO_VPS
            : null,
      atualizandoDesde: pedidoVivo ? g.pedidoEm : null,
      resultado: g.pedidoEm && !pedidoVivo ? resultado : null,
    }
  }

  async procura(): Promise<EstadoAtualizacao> {
    if (this.o.modo === 'nenhum') return this.estado()
    if (!this.procurando)
      this.procurando = procuraNovidade(this.o.busca, this.o.canal, this.o.versao, this.o.modo === 'vps')
        .then((nova) => this.guarda({ nova, procurouEm: this.agora(), erro: null }))
        .catch((e) => this.guarda({ procurouEm: this.agora(), erro: (e as Error).message.slice(0, 200) }))
        .finally(() => {
          this.procurando = null
        })
    await this.procurando
    return this.estado()
  }

  mudaAutomatica(automatica: boolean) {
    this.guarda({ automatica })
    return this.estado()
  }

  pede(): EstadoAtualizacao {
    const e = this.estado()
    if (!e.podeAplicar)
      throw new Falha('This server does not update from the button. Run the command on the server.')
    if (!e.nova) throw new Falha('There is no new version to install.')
    if (e.atualizandoDesde) return e
    const tmp = `${this.pedido}.tmp`
    writeFileSync(tmp, `${JSON.stringify({ em: this.agora() })}\n`, { mode: 0o600 })
    renameSync(tmp, this.pedido)
    this.guarda({ pedidoEm: this.agora() })
    this.o.log?.(`atualização pedida para a ${e.nova.versao}`)
    return this.estado()
  }

  async tique() {
    if (this.o.modo === 'nenhum') return
    const g = this.guardado()
    const r = this.resultadoDepoisDoPedido(g)
    if (r && !r.ok && g.nova && g.recusada !== g.nova.versao) this.guarda({ recusada: g.nova.versao })
    if (!g.procurouEm || this.agora() - g.procurouEm >= INTERVALO_PROCURA) await this.procura()
    const e = this.estado()
    const recusada = this.guardado().recusada
    if (
      e.automatica &&
      e.podeAplicar &&
      e.nova &&
      !e.atualizandoDesde &&
      e.nova.versao !== recusada &&
      this.hora() === 4 &&
      this.o.db.trabalhando() === 0 &&
      !(e.resultado && !e.resultado.ok && this.agora() - e.resultado.em < 20 * HORA)
    ) {
      this.pede()
    }
  }

  limpaPedidoVelho() {
    try {
      if (this.agora() - statSync(this.pedido).mtimeMs > PEDIDO_SEM_RESULTADO_VENCE)
        rmSync(this.pedido, { force: true })
    } catch {}
  }
}
