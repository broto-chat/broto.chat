import { chmodSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { Id } from '@broto/tipos'
import { Falha } from './falha'

const LOGIN_DE_FORA =
  /^(ANTHROPIC_(API_KEY|AUTH_TOKEN|BASE_URL|IDENTITY_TOKEN\w*)|CLAUDE_CODE_(OAUTH_\w+|USE_\w+|HOST_\w+|CUSTOM_OAUTH_URL|FORCE_WINDOWS_CREDMAN|\w+_FILE_DESCRIPTOR)|CLAUDE_SECURESTORAGE_CONFIG_DIR|CLAUDE_CONFIG_DIR|USE_STAGING_OAUTH|USE_LOCAL_OAUTH)$/

export function ambienteDaConta(pasta: string, base: Record<string, string | undefined> = process.env) {
  const env: Record<string, string> = {}
  for (const [k, v] of Object.entries(base)) if (v !== undefined && !LOGIN_DE_FORA.test(k)) env[k] = v
  env.CLAUDE_CONFIG_DIR = pasta
  env.BROWSER = 'none'
  return env
}

export const pastaDaConta = (dataDir: string, id: string) => join(dataDir, 'contas-ia', id)

export const ENTRADA_VALE_MS = 15 * 60_000
const ESPERA_ENDERECO_MS = 15_000
const ESPERA_FIM_DEPOIS_DO_CODIGO_MS = 60_000
const ESPERA_STATUS_E_SAIDA_MS = 10_000
const ENTRADAS_AO_MESMO_TEMPO = 4
const MAIOR_CODIGO = 2000
const GUARDA_SAIDA = 16_000
const FALHA_FICA_VISIVEL_MS = 5 * 60_000
const EMAIL = /^[^\s@]+@[^\s@]+$/
const ENDERECO_DA_ANTHROPIC = /https:\/\/(?:claude\.ai|claude\.com|console\.anthropic\.com)\/[^\s"'<>]+/

// biome-ignore lint/suspicious/noControlCharactersInRegex: tira as cores (ESC [ ... ) da saída do terminal
const tiraAnsi = (t: string) => t.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')

export const enderecoDeEntrada = (saida: string) => ENDERECO_DA_ANTHROPIC.exec(tiraAnsi(saida))?.[0] ?? ''

export interface StatusClaude {
  logado: boolean
  email?: string
  plano?: string
  incerto?: boolean
  motivo?: string
}

export function leStatus(codigo: number | null, saida: string): StatusClaude {
  let o: Record<string, unknown>
  try {
    o = JSON.parse(saida.trim() || 'null') as Record<string, unknown>
  } catch {
    return { logado: false, incerto: true }
  }
  if (!o || typeof o !== 'object' || typeof o.loggedIn !== 'boolean') return { logado: false, incerto: true }
  const email =
    typeof o.email === 'string' && o.email.length <= 254 && EMAIL.test(o.email) ? o.email : undefined
  const plano =
    typeof o.subscriptionType === 'string' && /^[a-z0-9_ -]{1,30}$/i.test(o.subscriptionType)
      ? o.subscriptionType
      : undefined
  const logado = o.loggedIn === true && codigo === 0 && o.authMethod === 'claude.ai'
  const metodo = typeof o.authMethod === 'string' ? o.authMethod.slice(0, 40) : ''
  const motivo = logado
    ? undefined
    : o.loggedIn !== true
      ? 'O Claude Code desta conta saiu do login. Entre de novo.'
      : metodo && metodo !== 'claude.ai'
        ? `O Claude Code desta conta está entrando por ${metodo}, não pela assinatura. Entre de novo.`
        : 'O Claude Code não confirmou o login desta conta. Entre de novo.'
  return {
    logado,
    ...(email ? { email } : {}),
    ...(plano ? { plano } : {}),
    ...(motivo ? { motivo } : {}),
  }
}

export function codigoValido(codigo: string): string | null {
  const c = codigo.trim()
  // biome-ignore lint/suspicious/noControlCharactersInRegex: recusar caractere de controle é o objetivo
  if (!c || c.length > MAIOR_CODIGO || /[\s\x00-\x1f\x7f]/.test(c)) return null
  return c
}

type EstadoEntrada = 'esperando-codigo' | 'conferindo' | 'pronta' | 'falhou' | 'expirou'

export interface Entrada {
  id: string
  workspaceId: Id
  pessoaId: Id
  contaId: Id | null
  reservada: Id | null
  pasta: string
  url: string
  estado: EstadoEntrada
  erro?: string
  status?: StatusClaude
  criadaEm: number
}

interface Processo {
  escreve(texto: string): void
  mata(): void
  saida(): string
  fim: Promise<number>
}

export type Executa = (args: string[], env: Record<string, string>) => Processo

export const executaDeVerdade: Executa = (args, env) => {
  const proc = Bun.spawn(args, { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', env })
  let texto = ''
  const le = async (s: ReadableStream<Uint8Array>) => {
    const dec = new TextDecoder()
    for await (const parte of s) {
      texto += dec.decode(parte, { stream: true })
      if (texto.length > GUARDA_SAIDA) texto = texto.slice(-GUARDA_SAIDA)
    }
  }
  void le(proc.stdout)
  void le(proc.stderr)
  return {
    escreve: (t) => {
      proc.stdin.write(t)
      proc.stdin.flush()
    },
    mata: () => proc.kill(),
    saida: () => texto,
    fim: proc.exited,
  }
}

const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function comPrazo<T>(p: Promise<T>, ms: number, aoVencer: () => void): Promise<T | null> {
  let t: ReturnType<typeof setTimeout> | undefined
  const venceu = new Promise<null>((r) => {
    t = setTimeout(() => {
      aoVencer()
      r(null)
    }, ms)
  })
  const r = await Promise.race([p, venceu])
  clearTimeout(t)
  return r
}

export class LoginsClaude {
  private entradas = new Map<
    string,
    Entrada & { proc: Processo | null; vence: ReturnType<typeof setTimeout> }
  >()

  constructor(
    private readonly o: {
      dataDir: string
      bin: string
      executa?: Executa
      novoId: () => string
    },
  ) {}

  private get executa() {
    return this.o.executa ?? executaDeVerdade
  }

  async status(pasta: string): Promise<StatusClaude> {
    if (!existsSync(pasta)) return { logado: false }
    const p = this.executa([this.o.bin, 'auth', 'status', '--json'], ambienteDaConta(pasta))
    const codigo = await comPrazo(p.fim, ESPERA_STATUS_E_SAIDA_MS, () => p.mata())
    if (codigo === null) return { logado: false, incerto: true }
    return leStatus(codigo, p.saida())
  }

  async remove(pasta: string) {
    if (existsSync(pasta)) {
      const p = this.executa([this.o.bin, 'auth', 'logout'], ambienteDaConta(pasta))
      await comPrazo(p.fim, ESPERA_STATUS_E_SAIDA_MS, () => p.mata())
    }
    rmSync(pasta, { recursive: true, force: true })
  }

  async comeca(workspaceId: Id, pessoaId: Id, contaId: Id | null): Promise<Entrada> {
    const ativas = [...this.entradas.values()].filter(
      (e) => e.estado === 'esperando-codigo' || e.estado === 'conferindo',
    )
    if (ativas.length >= ENTRADAS_AO_MESMO_TEMPO)
      throw new Falha('Too many sign-ins in progress. Finish one or wait a few minutes.')
    for (const e of ativas) if (contaId && e.contaId === contaId) this.cancela(e.id)
    const id = this.o.novoId()
    const reservada = contaId ? null : this.o.novoId()
    const pasta = pastaDaConta(this.o.dataDir, contaId ?? (reservada as Id))
    mkdirSync(pasta, { recursive: true, mode: 0o700 })
    chmodSync(pasta, 0o700)
    const proc = this.executa([this.o.bin, 'auth', 'login', '--claudeai'], ambienteDaConta(pasta))
    let url = ''
    const ate = Date.now() + ESPERA_ENDERECO_MS
    while (!url && Date.now() < ate) {
      url = enderecoDeEntrada(proc.saida())
      if (!url) await dorme(150)
    }
    if (!url) {
      proc.mata()
      if (!contaId) rmSync(pasta, { recursive: true, force: true })
      throw new Falha(
        'Claude Code did not show the sign-in address. Check that `claude` is installed on this server.',
      )
    }
    const entrada = {
      id,
      workspaceId,
      pessoaId,
      contaId,
      reservada,
      pasta,
      url,
      estado: 'esperando-codigo' as EstadoEntrada,
      criadaEm: Date.now(),
      proc,
      vence: setTimeout(() => this.expira(id), ENTRADA_VALE_MS),
    }
    this.entradas.set(id, entrada)
    void proc.fim.then(() => {
      const e = this.entradas.get(id)
      if (e?.estado === 'esperando-codigo')
        this.falha(id, 'Claude Code stopped before the code. Start again.')
    })
    return this.publica(entrada)
  }

  private publica(e: Entrada): Entrada {
    const { id, workspaceId, pessoaId, contaId, reservada, pasta, url, estado, erro, status, criadaEm } = e
    return {
      id,
      workspaceId,
      pessoaId,
      contaId,
      reservada,
      pasta,
      url,
      estado,
      ...(erro ? { erro } : {}),
      ...(status ? { status } : {}),
      criadaEm,
    }
  }

  entrada(id: string): Entrada | null {
    const e = this.entradas.get(id)
    return e ? this.publica(e) : null
  }

  async codigo(id: string, bruto: string): Promise<Entrada> {
    const e = this.entradas.get(id)
    if (!e || e.estado !== 'esperando-codigo' || !e.proc)
      throw new Falha('That sign-in is not waiting for a code. Start again.')
    const codigo = codigoValido(bruto)
    if (!codigo)
      throw new Falha('That code does not look like the one on the Anthropic page. Copy the whole code.')
    e.estado = 'conferindo'
    e.proc.escreve(`${codigo}\n`)
    const fim = await comPrazo(e.proc.fim, ESPERA_FIM_DEPOIS_DO_CODIGO_MS, () => e.proc?.mata())
    e.proc = null
    if (fim === null) return this.falha(id, 'Claude Code did not finish signing in on time. Start again.')
    const st = await this.status(e.pasta)
    if (!st.logado)
      return this.falha(
        id,
        st.incerto
          ? 'Não deu para conferir a entrada. Comece de novo.'
          : 'A Anthropic não aceitou esse código. Comece de novo e cole o código inteiro.',
      )
    clearTimeout(e.vence)
    e.estado = 'pronta'
    e.status = st
    return this.publica(e)
  }

  fixaPasta(id: string, contaId: Id): string {
    const e = this.entradas.get(id)
    if (!e) throw new Error('sign-in disappeared')
    if (e.contaId) return e.pasta
    if (contaId !== e.reservada) throw new Error('the account is not the one reserved for this sign-in')
    e.contaId = contaId
    return e.pasta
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
    e.proc?.mata()
    clearTimeout(e.vence)
    if (!e.contaId) rmSync(e.pasta, { recursive: true, force: true })
    this.entradas.delete(id)
  }

  private falha(id: string, erro: string): Entrada {
    const e = this.entradas.get(id)
    if (!e) throw new Error(erro)
    e.proc?.mata()
    e.proc = null
    clearTimeout(e.vence)
    if (!e.contaId) rmSync(e.pasta, { recursive: true, force: true })
    e.estado = 'falhou'
    e.erro = erro
    setTimeout(() => this.entradas.delete(id), FALHA_FICA_VISIVEL_MS).unref?.()
    return this.publica(e)
  }

  private expira(id: string) {
    const e = this.entradas.get(id)
    if (!e || (e.estado !== 'esperando-codigo' && e.estado !== 'conferindo')) return
    this.falha(id, 'The sign-in expired. Start again.')
    e.estado = 'expirou'
  }
}
