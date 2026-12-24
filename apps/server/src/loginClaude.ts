import { chmodSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { Id } from '@broto/types'
import { Failure } from './failure'

const OUTSIDE_LOGIN =
  /^(ANTHROPIC_(API_KEY|AUTH_TOKEN|BASE_URL|IDENTITY_TOKEN\w*)|CLAUDE_CODE_(OAUTH_\w+|USE_\w+|HOST_\w+|CUSTOM_OAUTH_URL|FORCE_WINDOWS_CREDMAN|\w+_FILE_DESCRIPTOR)|CLAUDE_SECURESTORAGE_CONFIG_DIR|CLAUDE_CONFIG_DIR|USE_STAGING_OAUTH|USE_LOCAL_OAUTH)$/

export function accountEnvironment(folder: string, base: Record<string, string | undefined> = process.env) {
  const env: Record<string, string> = {}
  for (const [k, v] of Object.entries(base)) if (v !== undefined && !OUTSIDE_LOGIN.test(k)) env[k] = v
  env.CLAUDE_CONFIG_DIR = folder
  env.BROWSER = 'none'
  return env
}

export const accountFolder = (dataDir: string, id: string) => join(dataDir, 'contas-ia', id)

export const LOGIN_VALID_MS = 15 * 60_000
const WAIT_ADDRESS_MS = 15_000
const WAIT_CODE_END_AFTER_MS = 60_000
const WAIT_STATUS_AND_OUTPUT_MS = 10_000
const CONCURRENT_INPUTS = 4
const LARGEST_CODE = 2000
const SAVE_OUTPUT = 16_000
const FAILURE_STAYS_VISIBLE_MS = 5 * 60_000
const EMAIL = /^[^\s@]+@[^\s@]+$/
const ANTHROPIC_ADDRESS = /https:\/\/(?:claude\.ai|claude\.com|console\.anthropic\.com)\/[^\s"'<>]+/

// biome-ignore lint/suspicious/noControlCharactersInRegex: strips the colors (ESC [ ... ) from the terminal output
const stripAnsi = (t: string) => t.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')

export const loginAddress = (output: string) => ANTHROPIC_ADDRESS.exec(stripAnsi(output))?.[0] ?? ''

export interface StatusClaude {
  logado: boolean
  email?: string
  plano?: string
  incerto?: boolean
  motivo?: string
}

export function readStatus(code: number | null, output: string): StatusClaude {
  let o: Record<string, unknown>
  try {
    o = JSON.parse(output.trim() || 'null') as Record<string, unknown>
  } catch {
    return { logado: false, incerto: true }
  }
  if (!o || typeof o !== 'object' || typeof o.loggedIn !== 'boolean') return { logado: false, incerto: true }
  const email =
    typeof o.email === 'string' && o.email.length <= 254 && EMAIL.test(o.email) ? o.email : undefined
  const plan =
    typeof o.subscriptionType === 'string' && /^[a-z0-9_ -]{1,30}$/i.test(o.subscriptionType)
      ? o.subscriptionType
      : undefined
  const logado = o.loggedIn === true && code === 0 && o.authMethod === 'claude.ai'
  const reason = logado
    ? undefined
    : o.loggedIn !== true
      ? 'Claude Code on this account signed out. Sign in again.'
      : typeof o.authMethod === 'string' && o.authMethod && o.authMethod !== 'claude.ai'
        ? 'Claude Code on this account is signing in with another method, not the subscription. Sign in again.'
        : 'Claude Code did not confirm the sign-in on this account. Sign in again.'
  return {
    logado,
    ...(email ? { email } : {}),
    ...(plan ? { plano: plan } : {}),
    ...(reason ? { motivo: reason } : {}),
  }
}

export function validCode(code: string): string | null {
  const c = code.trim()
  // biome-ignore lint/suspicious/noControlCharactersInRegex: refusing control characters is the goal
  if (!c || c.length > LARGEST_CODE || /[\s\x00-\x1f\x7f]/.test(c)) return null
  return c
}

type LoginAttemptState = 'esperando-codigo' | 'conferindo' | 'pronta' | 'falhou' | 'expirou'

export interface LoginAttempt {
  id: string
  workspaceId: Id
  pessoaId: Id
  contaId: Id | null
  reservada: Id | null
  pasta: string
  url: string
  estado: LoginAttemptState
  erro?: string
  status?: StatusClaude
  criadaEm: number
}

interface Process {
  escreve(text: string): void
  mata(): void
  saida(): string
  fim: Promise<number>
}

export type Run = (args: string[], env: Record<string, string>) => Process

export const runForReal: Run = (args, env) => {
  const proc = Bun.spawn(args, { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', env })
  let text = ''
  const read = async (s: ReadableStream<Uint8Array>) => {
    const dec = new TextDecoder()
    for await (const part of s) {
      text += dec.decode(part, { stream: true })
      if (text.length > SAVE_OUTPUT) text = text.slice(-SAVE_OUTPUT)
    }
  }
  void read(proc.stdout)
  void read(proc.stderr)
  return {
    escreve: (t) => {
      proc.stdin.write(t)
      proc.stdin.flush()
    },
    mata: () => proc.kill(),
    saida: () => text,
    fim: proc.exited,
  }
}

const SERVER_STATUS_VALID_MS = 60_000

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function withDeadline<T>(p: Promise<T>, ms: number, onExpire: () => void): Promise<T | null> {
  let t: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<null>((r) => {
    t = setTimeout(() => {
      onExpire()
      r(null)
    }, ms)
  })
  const r = await Promise.race([p, expired])
  clearTimeout(t)
  return r
}

export class LoginsClaude {
  private entradas = new Map<
    string,
    LoginAttempt & { proc: Process | null; vence: ReturnType<typeof setTimeout> }
  >()

  constructor(
    private readonly o: {
      dataDir: string
      bin: string
      executa?: Run
      novoId: () => string
    },
  ) {}

  private get executa() {
    return this.o.executa ?? runForReal
  }

  async status(folder: string): Promise<StatusClaude> {
    if (!existsSync(folder)) return { logado: false }
    const p = this.executa([this.o.bin, 'auth', 'status', '--json'], accountEnvironment(folder))
    const code = await withDeadline(p.fim, WAIT_STATUS_AND_OUTPUT_MS, () => p.mata())
    if (code === null) return { logado: false, incerto: true }
    return readStatus(code, p.saida())
  }

  private server: { at: number; status: Promise<StatusClaude> } | null = null

  /** Login do próprio servidor: o mesmo ambiente com que o motor roda o Claude Code sem conta. */
  serverStatus(): Promise<StatusClaude> {
    if (this.server && Date.now() - this.server.at < SERVER_STATUS_VALID_MS) return this.server.status
    this.server = { at: Date.now(), status: this.askServerStatus() }
    return this.server.status
  }

  private async askServerStatus(): Promise<StatusClaude> {
    const env: Record<string, string> = {}
    for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v
    try {
      const p = this.executa([this.o.bin, 'auth', 'status', '--json'], env)
      const code = await withDeadline(p.fim, WAIT_STATUS_AND_OUTPUT_MS, () => p.mata())
      return code === null ? { logado: false, incerto: true } : readStatus(code, p.saida())
    } catch {
      // Claude Code não instalado neste servidor.
      return { logado: false }
    }
  }

  async remove(folder: string) {
    if (existsSync(folder)) {
      const p = this.executa([this.o.bin, 'auth', 'logout'], accountEnvironment(folder))
      await withDeadline(p.fim, WAIT_STATUS_AND_OUTPUT_MS, () => p.mata())
    }
    rmSync(folder, { recursive: true, force: true })
  }

  async start(workspaceId: Id, personId: Id, accountId: Id | null): Promise<LoginAttempt> {
    const active = [...this.entradas.values()].filter(
      (e) => e.estado === 'esperando-codigo' || e.estado === 'conferindo',
    )
    if (active.length >= CONCURRENT_INPUTS)
      throw new Failure('Too many sign-ins in progress. Finish one or wait a few minutes.')
    for (const e of active) if (accountId && e.contaId === accountId) this.cancel(e.id)
    const id = this.o.novoId()
    const reservada = accountId ? null : this.o.novoId()
    const folder = accountFolder(this.o.dataDir, accountId ?? (reservada as Id))
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    chmodSync(folder, 0o700)
    const proc = this.executa([this.o.bin, 'auth', 'login', '--claudeai'], accountEnvironment(folder))
    let url = ''
    const until = Date.now() + WAIT_ADDRESS_MS
    while (!url && Date.now() < until) {
      url = loginAddress(proc.saida())
      if (!url) await sleep(150)
    }
    if (!url) {
      proc.mata()
      if (!accountId) rmSync(folder, { recursive: true, force: true })
      throw new Failure(
        'Claude Code did not show the sign-in address. Check that `claude` is installed on this server.',
      )
    }
    const input = {
      id,
      workspaceId,
      pessoaId: personId,
      contaId: accountId,
      reservada,
      pasta: folder,
      url,
      estado: 'esperando-codigo' as LoginAttemptState,
      criadaEm: Date.now(),
      proc,
      vence: setTimeout(() => this.expire(id), LOGIN_VALID_MS),
    }
    this.entradas.set(id, input)
    void proc.fim.then(() => {
      const e = this.entradas.get(id)
      if (e?.estado === 'esperando-codigo')
        this.failure(id, 'Claude Code stopped before the code. Start again.')
    })
    return this.open(input)
  }

  private open(e: LoginAttempt): LoginAttempt {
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

  input(id: string): LoginAttempt | null {
    const e = this.entradas.get(id)
    return e ? this.open(e) : null
  }

  async code(id: string, raw: string): Promise<LoginAttempt> {
    const e = this.entradas.get(id)
    if (!e || e.estado !== 'esperando-codigo' || !e.proc)
      throw new Failure('That sign-in is not waiting for a code. Start again.')
    const code = validCode(raw)
    if (!code)
      throw new Failure('That code does not look like the one on the Anthropic page. Copy the whole code.')
    e.estado = 'conferindo'
    e.proc.escreve(`${code}\n`)
    const end = await withDeadline(e.proc.fim, WAIT_CODE_END_AFTER_MS, () => e.proc?.mata())
    e.proc = null
    if (end === null) return this.failure(id, 'Claude Code did not finish signing in on time. Start again.')
    const st = await this.status(e.pasta)
    if (!st.logado)
      return this.failure(
        id,
        st.incerto
          ? 'Could not verify the sign-in. Start again.'
          : 'Anthropic did not accept that code. Start again and paste the whole code.',
      )
    clearTimeout(e.vence)
    e.estado = 'pronta'
    e.status = st
    return this.open(e)
  }

  pinFolder(id: string, accountId: Id): string {
    const e = this.entradas.get(id)
    if (!e) throw new Error('sign-in disappeared')
    if (e.contaId) return e.pasta
    if (accountId !== e.reservada) throw new Error('the account is not the one reserved for this sign-in')
    e.contaId = accountId
    return e.pasta
  }

  close(id: string) {
    const e = this.entradas.get(id)
    if (!e) return
    clearTimeout(e.vence)
    this.entradas.delete(id)
  }

  cancel(id: string) {
    const e = this.entradas.get(id)
    if (!e) return
    e.proc?.mata()
    clearTimeout(e.vence)
    if (!e.contaId) rmSync(e.pasta, { recursive: true, force: true })
    this.entradas.delete(id)
  }

  private failure(id: string, error: string): LoginAttempt {
    const e = this.entradas.get(id)
    if (!e) throw new Error(error)
    e.proc?.mata()
    e.proc = null
    clearTimeout(e.vence)
    if (!e.contaId) rmSync(e.pasta, { recursive: true, force: true })
    e.estado = 'falhou'
    e.erro = error
    setTimeout(() => this.entradas.delete(id), FAILURE_STAYS_VISIBLE_MS).unref?.()
    return this.open(e)
  }

  private expire(id: string) {
    const e = this.entradas.get(id)
    if (!e || (e.estado !== 'esperando-codigo' && e.estado !== 'conferindo')) return
    this.failure(id, 'The sign-in expired. Start again.')
    e.estado = 'expirou'
  }
}
