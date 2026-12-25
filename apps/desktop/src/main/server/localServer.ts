import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { moveSecretsToStdin } from '@broto/types/stdinSecrets'
import { NEWER_DATABASE_EXIT, type VersionsHealthServer } from '@broto/types/versions'
import { app, safeStorage } from 'electron'
import { config } from '../config/config'
import { tr } from '../i18n'
import { isAdhocApp } from '../security/appSignature'
import { orphans, type Process, psList, tasklistList } from './orphans'
import { localSignInEnabled, trustProxy } from './proxy'
import { migrateSecret, secretSource } from './secretSource'

export const PREFERRED_PORT = 47821

const empacotado = app.isPackaged
const appFolder = app.getAppPath()
export const resources = empacotado ? process.resourcesPath : join(appFolder, 'resources')
export const repoRoot = join(appFolder, '..', '..')
export const data = join(app.getPath('userData'), 'dados')
export const records = app.getPath('logs')
const exe = process.platform === 'win32' ? '.exe' : ''

export function program(name: 'broto-servidor' | 'broto-maquina', code: string): [string, string[]] {
  return empacotado
    ? [join(resources, 'servidor', `${name}${exe}`), []]
    : ['bun', [join(repoRoot, 'apps', code, 'src', 'main.ts')]]
}

const processFile = () => join(app.getPath('userData'), 'processos.json')

function anotados(): Set<number> {
  try {
    return new Set(JSON.parse(readFileSync(processFile(), 'utf8')) as number[])
  } catch {
    return new Set()
  }
}

function saveAnotados(pids: Set<number>) {
  try {
    writeFileSync(processFile(), JSON.stringify([...pids]))
  } catch {}
}

export function note(pid: number | undefined) {
  if (!pid) return
  saveAnotados(anotados().add(pid))
}

export function take(pid: number | undefined) {
  const pids = anotados()
  if (pid && pids.delete(pid)) saveAnotados(pids)
}

const processList = () =>
  new Promise<Process[]>((ok) => {
    if (process.platform === 'win32')
      execFile('tasklist', ['/FO', 'CSV', '/NH'], (e, output) => ok(e ? [] : tasklistList(output)))
    else
      execFile('ps', ['-x', '-ww', '-o', 'pid=,ppid=,command='], (e, output) => ok(e ? [] : psList(output)))
  })

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export async function endOrphans(): Promise<number> {
  if (!empacotado) return 0
  const pids = orphans(await processList(), {
    pasta: join(resources, 'servidor'),
    eu: process.pid,
    anotados: anotados(),
  })
  for (const pid of pids)
    try {
      process.kill(pid, 'SIGTERM')
    } catch {}
  const end = Date.now() + 5000
  while (pids.some(alive) && Date.now() < end) await new Promise((ok) => setTimeout(ok, 200))
  for (const pid of pids.filter(alive))
    try {
      process.kill(pid, 'SIGKILL')
    } catch {}
  saveAnotados(new Set())
  return pids.length
}

let cleanup: Promise<number> | null = null
export const clearOrphans = () => {
  cleanup ??= endOrphans()
  return cleanup
}

let server: ChildProcess | null = null
let port = 0
let leaving = false
let quedas = 0
let newerDatabase = false
const LOCAL_SERVER_WAIT_MS = 10 * 60_000
export const appToken = randomBytes(32).toString('base64url')

export const address = () => (port ? `http://localhost:${port}` : '')
export const running = () => Boolean(server)

export function publicAddress(): string {
  const a = config().alcance
  if (a.tipo === 'endereco') return a.endereco.replace(/\/$/, '')
  if ((a.tipo === 'tailscale' || a.tipo === 'funnel') && tailscaleAddress) return tailscaleAddress
  return address()
}
let tailscaleAddress = ''
export const setTailscaleAddress = (e: string) => {
  tailscaleAddress = e
}

function freePort(preferred: number): Promise<number> {
  const attempt = (p: number) =>
    new Promise<number>((ok, failure) => {
      const s = createServer()
      s.once('error', failure)
      s.listen(p, '127.0.0.1', () => {
        const q = (s.address() as { port: number }).port
        s.close(() => ok(q))
      })
    })
  return attempt(preferred).catch(() => attempt(0))
}

export const guardEnvironment = () => ({ BROTO_GUARD: app.getPath('userData') })

let pathCache = ''
export function terminalPath(): Promise<string> {
  if (pathCache) return Promise.resolve(pathCache)
  if (process.platform === 'win32') {
    pathCache = process.env.PATH ?? ''
    return Promise.resolve(pathCache)
  }
  const extra = [
    '/opt/homebrew/bin',
    '/opt/homebrew/sbin',
    '/usr/local/bin',
    join(homedir(), '.bun', 'bin'),
    join(homedir(), '.local', 'bin'),
    join(homedir(), '.npm-global', 'bin'),
  ]
  const merge = (...lists: string[]) =>
    [...new Set(lists.flatMap((l) => l.split(delimiter)).filter(Boolean))].join(delimiter)
  return new Promise((ok) => {
    const sh = process.env.SHELL || '/bin/zsh'
    execFile(sh, ['-ilc', 'printf "%s" "$PATH"'], { timeout: 4000 }, (error, output) => {
      pathCache = merge(
        error ? '' : (String(output).trim().split('\n').pop() ?? ''),
        process.env.PATH ?? '',
        extra.join(delimiter),
      )
      ok(pathCache)
    })
  })
}

async function masterSecret(): Promise<string | undefined> {
  const saved = join(app.getPath('userData'), 'segredo.keychain')
  const adhoc = await isAdhocApp()
  const source = secretSource({
    temArquivo: existsSync(join(data, 'segredo')),
    temKeychain: existsSync(saved),
    adhoc,
    cofreDisponivel: () => safeStorage.isEncryptionAvailable(),
  })
  if (source === 'keychain-ler') return safeStorage.decryptString(readFileSync(saved))
  if (source === 'keychain-novo') {
    const fresh = randomBytes(32).toString('base64url')
    writeFileSync(saved, safeStorage.encryptString(fresh), { mode: 0o600 })
    return fresh
  }
  if (source === 'migrar') {
    try {
      migrateSecret(saved, join(data, 'segredo'), (d) => safeStorage.decryptString(d))
    } catch (e) {
      console.error('could not migrate the secret from the Keychain', e)
      throw new Error(tr('server.secretLocked'))
    }
  }
  return undefined
}

export async function enableServer(onFall: (error: string) => void): Promise<string> {
  if (server) await toServer()
  await clearOrphans()
  leaving = false
  newerDatabase = false
  mkdirSync(data, { recursive: true })
  mkdirSync(records, { recursive: true })
  port = await freePort(port || PREFERRED_PORT)
  const secret = await masterSecret()
  const full: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: await terminalPath(),
    NODE_ENV: 'production',
    PORT: String(port),
    HOST: config().alcance.tipo === 'endereco' ? '0.0.0.0' : '127.0.0.1',
    PUBLIC_URL: publicAddress(),
    ...(trustProxy(config().alcance.tipo) ? { TRUST_PROXY: 'true' } : {}),
    ENTRAR_NESTE_COMPUTADOR: localSignInEnabled(config().alcance.tipo) ? 'ligado' : 'desligado',
    ENDERECO_INTERNO: address(),
    DATA_DIR: data,
    APP_TOKEN: appToken,
    ...guardEnvironment(),
    ...(empacotado ? { MAQUINA_BIN: join(resources, 'servidor', `broto-maquina${exe}`) } : {}),
    WEB_DIR: empacotado ? join(resources, 'web') : join(repoRoot, 'apps', 'web', 'dist'),
    ...(secret ? { BROTO_SECRET: secret } : {}),
  }
  const [cmd, args] = program('broto-servidor', 'server')
  const log = createWriteStream(join(records, 'servidor.log'), { flags: 'a' })
  log.write(`\n--- ${new Date().toISOString()} ligando em ${address()}\n`)
  const { env, input } = moveSecretsToStdin(full)
  const s = spawn(cmd, args, { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
  s.stdin?.on('error', () => {})
  s.stdin?.end(input)
  server = s
  note(s.pid)
  s.stdout?.pipe(log, { end: false })
  s.stderr?.pipe(log, { end: false })
  s.on('exit', (code, signal) => {
    take(s.pid)
    log.write(`--- server exited (code ${code}, signal ${signal})\n`)
    if (server === s) server = null
    if (leaving) return
    if (code === NEWER_DATABASE_EXIT) {
      newerDatabase = true
      return
    }
    quedas++
    if (quedas > 5) {
      onFall(tr('server.crashed', { quedas, log: join(records, 'servidor.log') }))
      return
    }
    setTimeout(() => enableServer(onFall).catch((e) => onFall((e as Error).message)), 1000 * quedas)
  })
  await waitReady(address(), LOCAL_SERVER_WAIT_MS)
  quedas = 0
  return address()
}

export async function waitReady(base: string, limitMs = 30_000) {
  const end = Date.now() + limitMs
  while (Date.now() < end) {
    try {
      const r = await fetch(`${base}/api/health`)
      if (r.ok) return
    } catch {}
    if (!server) throw new Error(tr(newerDatabase ? 'server.newerData' : 'server.noStart'))
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error(tr('server.slow'))
}

export function toServer(): Promise<void> {
  leaving = true
  const s = server
  if (!s) return Promise.resolve()
  return new Promise((ok) => {
    const deadline = setTimeout(() => {
      s.kill('SIGKILL')
      ok()
    }, 5000)
    s.once('exit', () => {
      clearTimeout(deadline)
      ok()
    })
    s.kill('SIGTERM')
  })
}

export async function system<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`${address()}/api/system/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-broto-app': appToken, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  if (!r.ok) throw new Error(tr('server.refused', { status: r.status }))
  return (await r.json()) as T
}

export async function isBroto(base: string, ms = 2500): Promise<string | null> {
  try {
    const r = await fetch(`${base.replace(/\/$/, '')}/api/health`, { signal: AbortSignal.timeout(ms) })
    if (!r.ok) return null
    const j = (await r.json()) as { ok?: boolean; versao?: string }
    return j.ok ? (j.versao ?? 'dev') : null
  } catch {
    return null
  }
}

export async function brotoHealth(base: string, ms = 2500): Promise<VersionsHealthServer | null> {
  try {
    const r = await fetch(`${base.replace(/\/$/, '')}/api/health`, { signal: AbortSignal.timeout(ms) })
    if (!r.ok) return null
    const j = (await r.json()) as { ok?: boolean } & VersionsHealthServer
    return j.ok ? j : null
  } catch {
    return null
  }
}
