import { chmodSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { processEnvironment } from '@broto/config'
import type { Id } from '@broto/types'
import { Failure } from './failure'
import { accountFolder, type Run, runForReal } from './loginClaude'

const LOGIN_VALID_MS = 15 * 60_000
const WAIT_CODE_MS = 20_000
const WAIT_STATUS_MS = 10_000
const CONCURRENT_INPUTS = 4
const OUTSIDE_LOGIN = ['OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN', 'CODEX_HOME']
const ADDRESS = /https:\/\/auth\.openai\.com\/\S*/
const CODE = /\b[A-Z0-9]{4}-[A-Z0-9]{4,6}\b/

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, 'g')
const stripAnsi = (t: string) => t.replace(ANSI, '')
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function codexEnvironment(folder: string): Record<string, string> {
  const e = processEnvironment(OUTSIDE_LOGIN, { CODEX_HOME: folder, NO_COLOR: '1', BROWSER: 'none' })
  return Object.fromEntries(Object.entries(e).filter((x): x is [string, string] => x[1] !== undefined))
}

export function readAddressAndCode(output: string): { url: string; codigo: string } | null {
  const t = stripAnsi(output)
  const url = ADDRESS.exec(t)?.[0]
  const code = CODE.exec(t.slice(url ? t.indexOf(url) + url.length : 0))?.[0]
  return url && code ? { url, codigo: code } : null
}

export interface StatusCodex {
  logado: boolean
  incerto: boolean
  comChave: boolean
}

export function readStatusCodex(code: number | null, output: string): StatusCodex {
  const t = stripAnsi(output).toLowerCase()
  if (code === null) return { logado: false, incerto: true, comChave: false }
  const logado = code === 0 && t.includes('logged in') && !t.includes('not logged in')
  return { logado, incerto: false, comChave: logado && t.includes('api key') }
}

type CodexLoginAttemptState = 'esperando' | 'pronta' | 'falhou' | 'expirou'

export interface CodexLoginAttempt {
  id: string
  workspaceId: Id
  pessoaId: Id
  contaId: Id | null
  pasta: string
  url: string
  codigo: string
  estado: CodexLoginAttemptState
  erro?: string
  criadaEm: number
}

export class LoginsCodex {
  private entradas = new Map<
    string,
    CodexLoginAttempt & { mata: (() => void) | null; vence: ReturnType<typeof setTimeout> }
  >()
  private readonly executa: Run

  constructor(private readonly o: { bin: string; dataDir: string; novoId: () => string; executa?: Run }) {
    this.executa = o.executa ?? runForReal
  }

  async status(folder: string): Promise<StatusCodex> {
    const p = this.executa([this.o.bin, 'login', 'status'], codexEnvironment(folder))
    let expired = false
    const t = setTimeout(() => {
      expired = true
      p.mata()
    }, WAIT_STATUS_MS)
    const code = await p.fim
    clearTimeout(t)
    return readStatusCodex(expired ? null : code, p.saida())
  }

  async remove(folder: string) {
    const p = this.executa([this.o.bin, 'logout'], codexEnvironment(folder))
    await Promise.race([p.fim, sleep(WAIT_STATUS_MS)])
    rmSync(folder, { recursive: true, force: true })
  }

  async start(workspaceId: Id, personId: Id, accountId: Id | null): Promise<CodexLoginAttempt> {
    const active = [...this.entradas.values()].filter((e) => e.estado === 'esperando')
    if (active.length >= CONCURRENT_INPUTS)
      throw new Failure('Too many sign-ins in progress. Finish one or wait a few minutes.')
    for (const e of active) if (accountId && e.contaId === accountId) this.cancel(e.id)
    const id = this.o.novoId()
    const folder = accountFolder(this.o.dataDir, accountId ?? `entrando-${id}`)
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    chmodSync(folder, 0o700)
    const proc = this.executa([this.o.bin, 'login', '--device-auth'], codexEnvironment(folder))
    let finding: { url: string; codigo: string } | null = null
    const until = Date.now() + WAIT_CODE_MS
    while (!finding && Date.now() < until) {
      finding = readAddressAndCode(proc.saida())
      if (!finding) await sleep(150)
    }
    if (!finding) {
      proc.mata()
      if (!accountId) rmSync(folder, { recursive: true, force: true })
      throw new Failure(
        'Codex did not show the sign-in code. Check that `codex` is installed on this server.',
      )
    }
    const input = {
      id,
      workspaceId,
      pessoaId: personId,
      contaId: accountId,
      pasta: folder,
      url: finding.url,
      codigo: finding.codigo,
      estado: 'esperando' as CodexLoginAttemptState,
      criadaEm: Date.now(),
      mata: () => proc.mata(),
      vence: setTimeout(() => this.expire(id), LOGIN_VALID_MS),
    }
    this.entradas.set(id, input)
    void proc.fim.then(async (code) => {
      const e = this.entradas.get(id)
      if (!e || e.estado !== 'esperando') return
      e.mata = null
      if (code !== 0) return this.failure(id, 'The ChatGPT sign-in did not finish. Start again.')
      const st = await this.status(folder)
      if (!st.logado) return this.failure(id, 'Codex did not confirm the sign-in. Start again.')
      clearTimeout(e.vence)
      e.estado = 'pronta'
    })
    return this.open(input)
  }

  private open(e: CodexLoginAttempt): CodexLoginAttempt {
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

  input(id: string): CodexLoginAttempt | null {
    const e = this.entradas.get(id)
    return e ? this.open(e) : null
  }

  pinFolder(id: string, accountId: Id): string {
    const e = this.entradas.get(id)
    if (!e) throw new Error('sign-in disappeared')
    if (e.contaId) return e.pasta
    const destination = accountFolder(this.o.dataDir, accountId)
    rmSync(destination, { recursive: true, force: true })
    renameSync(e.pasta, destination)
    e.pasta = destination
    e.contaId = accountId
    return destination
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
    e.mata?.()
    clearTimeout(e.vence)
    if (!e.contaId) rmSync(e.pasta, { recursive: true, force: true })
    this.entradas.delete(id)
  }

  private failure(id: string, error: string) {
    const e = this.entradas.get(id)
    if (!e) return
    e.mata?.()
    e.mata = null
    clearTimeout(e.vence)
    if (!e.contaId) rmSync(e.pasta, { recursive: true, force: true })
    e.estado = 'falhou'
    e.erro = error
    setTimeout(() => this.entradas.delete(id), 5 * 60_000).unref?.()
  }

  private expire(id: string) {
    const e = this.entradas.get(id)
    if (!e || e.estado !== 'esperando') return
    this.failure(id, 'The sign-in expired. Start again.')
    e.estado = 'expirou'
  }
}

const byFolder = new Map<string, LoginsCodex>()

export function loginsCodexOf(o: { bin: string; dataDir: string }): LoginsCodex {
  const key = `${o.bin}|${o.dataDir}`
  let l = byFolder.get(key)
  if (!l) {
    l = new LoginsCodex({ ...o, novoId: () => crypto.randomUUID() })
    byFolder.set(key, l)
  }
  return l
}
