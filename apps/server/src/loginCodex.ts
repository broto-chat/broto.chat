import { chmodSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { ambienteDoProcesso } from '@broto/config'
import type { Id } from '@broto/tipos'
import { Falha } from './falha'
import { type Executa, executaDeVerdade, pastaDaConta } from './loginClaude'

const ENTRADA_VALE_MS = 15 * 60_000
const ESPERA_CODIGO_MS = 20_000
const ESPERA_STATUS_MS = 10_000
const ENTRADAS_AO_MESMO_TEMPO = 4
const LOGIN_DE_FORA = ['OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN', 'CODEX_HOME']
const ENDERECO = /https:\/\/auth\.openai\.com\/\S*/
const CODIGO = /\b[A-Z0-9]{4}-[A-Z0-9]{4,6}\b/

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, 'g')
const tiraAnsi = (t: string) => t.replace(ANSI, '')
const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function ambienteDoCodex(pasta: string): Record<string, string> {
  const e = ambienteDoProcesso(LOGIN_DE_FORA, { CODEX_HOME: pasta, NO_COLOR: '1', BROWSER: 'none' })
  return Object.fromEntries(Object.entries(e).filter((x): x is [string, string] => x[1] !== undefined))
}

export function leEnderecoECodigo(saida: string): { url: string; codigo: string } | null {
  const t = tiraAnsi(saida)
  const url = ENDERECO.exec(t)?.[0]
  const codigo = CODIGO.exec(t.slice(url ? t.indexOf(url) + url.length : 0))?.[0]
  return url && codigo ? { url, codigo } : null
}

export interface StatusCodex {
  logado: boolean
  incerto: boolean
  comChave: boolean
}

export function leStatusCodex(codigo: number | null, saida: string): StatusCodex {
  const t = tiraAnsi(saida).toLowerCase()
  if (codigo === null) return { logado: false, incerto: true, comChave: false }
  const logado = codigo === 0 && t.includes('logged in') && !t.includes('not logged in')
  return { logado, incerto: false, comChave: logado && t.includes('api key') }
}

type EstadoEntradaCodex = 'esperando' | 'pronta' | 'falhou' | 'expirou'

export interface EntradaCodex {
  id: string
  workspaceId: Id
  pessoaId: Id
  contaId: Id | null
  pasta: string
  url: string
  codigo: string
  estado: EstadoEntradaCodex
  erro?: string
  criadaEm: number
}

export class LoginsCodex {
  private entradas = new Map<
    string,
    EntradaCodex & { mata: (() => void) | null; vence: ReturnType<typeof setTimeout> }
  >()
  private readonly executa: Executa

  constructor(private readonly o: { bin: string; dataDir: string; novoId: () => string; executa?: Executa }) {
    this.executa = o.executa ?? executaDeVerdade
  }

  async status(pasta: string): Promise<StatusCodex> {
    const p = this.executa([this.o.bin, 'login', 'status'], ambienteDoCodex(pasta))
    let venceu = false
    const t = setTimeout(() => {
      venceu = true
      p.mata()
    }, ESPERA_STATUS_MS)
    const codigo = await p.fim
    clearTimeout(t)
    return leStatusCodex(venceu ? null : codigo, p.saida())
  }

  async remove(pasta: string) {
    const p = this.executa([this.o.bin, 'logout'], ambienteDoCodex(pasta))
    await Promise.race([p.fim, dorme(ESPERA_STATUS_MS)])
    rmSync(pasta, { recursive: true, force: true })
  }

  async comeca(workspaceId: Id, pessoaId: Id, contaId: Id | null): Promise<EntradaCodex> {
    const ativas = [...this.entradas.values()].filter((e) => e.estado === 'esperando')
    if (ativas.length >= ENTRADAS_AO_MESMO_TEMPO)
      throw new Falha('Too many sign-ins in progress. Finish one or wait a few minutes.')
    for (const e of ativas) if (contaId && e.contaId === contaId) this.cancela(e.id)
    const id = this.o.novoId()
    const pasta = pastaDaConta(this.o.dataDir, contaId ?? `entrando-${id}`)
    mkdirSync(pasta, { recursive: true, mode: 0o700 })
    chmodSync(pasta, 0o700)
    const proc = this.executa([this.o.bin, 'login', '--device-auth'], ambienteDoCodex(pasta))
    let achado: { url: string; codigo: string } | null = null
    const ate = Date.now() + ESPERA_CODIGO_MS
    while (!achado && Date.now() < ate) {
      achado = leEnderecoECodigo(proc.saida())
      if (!achado) await dorme(150)
    }
    if (!achado) {
      proc.mata()
      if (!contaId) rmSync(pasta, { recursive: true, force: true })
      throw new Falha('Codex did not show the sign-in code. Check that `codex` is installed on this server.')
    }
    const entrada = {
      id,
      workspaceId,
      pessoaId,
      contaId,
      pasta,
      url: achado.url,
      codigo: achado.codigo,
      estado: 'esperando' as EstadoEntradaCodex,
      criadaEm: Date.now(),
      mata: () => proc.mata(),
      vence: setTimeout(() => this.expira(id), ENTRADA_VALE_MS),
    }
    this.entradas.set(id, entrada)
    void proc.fim.then(async (codigo) => {
      const e = this.entradas.get(id)
      if (!e || e.estado !== 'esperando') return
      e.mata = null
      if (codigo !== 0) return this.falha(id, 'The ChatGPT sign-in did not finish. Start again.')
      const st = await this.status(pasta)
      if (!st.logado) return this.falha(id, 'Codex did not confirm the sign-in. Start again.')
      clearTimeout(e.vence)
      e.estado = 'pronta'
    })
    return this.publica(entrada)
  }

  private publica(e: EntradaCodex): EntradaCodex {
    const { id, workspaceId, pessoaId, contaId, pasta, url, codigo, estado, erro, criadaEm } = e
    return {
      id,
      workspaceId,
      pessoaId,
      contaId,
      pasta,
      url,
      codigo,
      estado,
      ...(erro ? { erro } : {}),
      criadaEm,
    }
  }

  entrada(id: string): EntradaCodex | null {
    const e = this.entradas.get(id)
    return e ? this.publica(e) : null
  }

  fixaPasta(id: string, contaId: Id): string {
    const e = this.entradas.get(id)
    if (!e) throw new Error('sign-in disappeared')
    if (e.contaId) return e.pasta
    const destino = pastaDaConta(this.o.dataDir, contaId)
    rmSync(destino, { recursive: true, force: true })
    renameSync(e.pasta, destino)
    e.pasta = destino
    e.contaId = contaId
    return destino
  }

  fecha(id: string) {
    const e = this.entradas.get(id)
    if (!e) return
    clearTimeout(e.vence)
    this.entradas.delete(id)
  }

  cancela(id: string) {
    const e = this.entradas.get(id)
    if (!e) return
    e.mata?.()
    clearTimeout(e.vence)
    if (!e.contaId) rmSync(e.pasta, { recursive: true, force: true })
    this.entradas.delete(id)
  }

  private falha(id: string, erro: string) {
    const e = this.entradas.get(id)
    if (!e) return
    e.mata?.()
    e.mata = null
    clearTimeout(e.vence)
    if (!e.contaId) rmSync(e.pasta, { recursive: true, force: true })
    e.estado = 'falhou'
    e.erro = erro
    setTimeout(() => this.entradas.delete(id), 5 * 60_000).unref?.()
  }

  private expira(id: string) {
    const e = this.entradas.get(id)
    if (!e || e.estado !== 'esperando') return
    this.falha(id, 'The sign-in expired. Start again.')
    e.estado = 'expirou'
  }
}

const porPasta = new Map<string, LoginsCodex>()

export function loginsCodexDe(o: { bin: string; dataDir: string }): LoginsCodex {
  const chave = `${o.bin}|${o.dataDir}`
  let l = porPasta.get(chave)
  if (!l) {
    l = new LoginsCodex({ ...o, novoId: () => crypto.randomUUID() })
    porPasta.set(chave, l)
  }
  return l
}
