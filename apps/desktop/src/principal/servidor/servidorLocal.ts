import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import type { VersionsHealthServer } from '@broto/tipos/versions'
import { app, safeStorage } from 'electron'
import { config } from '../config/config'
import { tr } from '../i18n'
import { teamIdDe } from '../seguranca/assinaturaApp'
import { fonteDoSegredo } from './fonteDoSegredo'
import { listaDoPs, listaDoTasklist, orfaos, type Processo } from './orfaos'
import { confiaNoProxy, entradaLocalLigada } from './proxy'

export const PORTA_PREFERIDA = 47821

const empacotado = app.isPackaged
const pastaDoApp = app.getAppPath()
export const recursos = empacotado ? process.resourcesPath : join(pastaDoApp, 'recursos')
export const raizRepo = join(pastaDoApp, '..', '..')
export const dados = join(app.getPath('userData'), 'dados')
export const registros = app.getPath('logs')
const exe = process.platform === 'win32' ? '.exe' : ''

export function programa(nome: 'broto-servidor' | 'broto-maquina', codigo: string): [string, string[]] {
  return empacotado
    ? [join(recursos, 'servidor', `${nome}${exe}`), []]
    : ['bun', [join(raizRepo, 'apps', codigo, 'src', 'main.ts')]]
}

const arquivoDosProcessos = () => join(app.getPath('userData'), 'processos.json')

function anotados(): Set<number> {
  try {
    return new Set(JSON.parse(readFileSync(arquivoDosProcessos(), 'utf8')) as number[])
  } catch {
    return new Set()
  }
}

function guardaAnotados(pids: Set<number>) {
  try {
    writeFileSync(arquivoDosProcessos(), JSON.stringify([...pids]))
  } catch {}
}

export function anota(pid: number | undefined) {
  if (!pid) return
  guardaAnotados(anotados().add(pid))
}

export function tira(pid: number | undefined) {
  const pids = anotados()
  if (pid && pids.delete(pid)) guardaAnotados(pids)
}

const listaProcessos = () =>
  new Promise<Processo[]>((ok) => {
    if (process.platform === 'win32')
      execFile('tasklist', ['/FO', 'CSV', '/NH'], (e, saida) => ok(e ? [] : listaDoTasklist(saida)))
    else
      execFile('ps', ['-x', '-ww', '-o', 'pid=,ppid=,command='], (e, saida) => ok(e ? [] : listaDoPs(saida)))
  })

const vivo = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export async function encerraOrfaos(): Promise<number> {
  if (!empacotado) return 0
  const pids = orfaos(await listaProcessos(), {
    pasta: join(recursos, 'servidor'),
    eu: process.pid,
    anotados: anotados(),
  })
  for (const pid of pids)
    try {
      process.kill(pid, 'SIGTERM')
    } catch {}
  const fim = Date.now() + 5000
  while (pids.some(vivo) && Date.now() < fim) await new Promise((ok) => setTimeout(ok, 200))
  for (const pid of pids.filter(vivo))
    try {
      process.kill(pid, 'SIGKILL')
    } catch {}
  guardaAnotados(new Set())
  return pids.length
}

let limpeza: Promise<number> | null = null
export const limpaOrfaos = () => {
  limpeza ??= encerraOrfaos()
  return limpeza
}

let servidor: ChildProcess | null = null
let porta = 0
let saindo = false
let quedas = 0
const ESPERA_DO_SERVIDOR_LOCAL_MS = 10 * 60_000
export const tokenDoApp = randomBytes(32).toString('base64url')

export const endereco = () => (porta ? `http://localhost:${porta}` : '')
export const rodando = () => Boolean(servidor)

export function enderecoPublico(): string {
  const a = config().alcance
  if (a.tipo === 'endereco') return a.endereco.replace(/\/$/, '')
  if ((a.tipo === 'tailscale' || a.tipo === 'funnel') && enderecoTailscale) return enderecoTailscale
  return endereco()
}
let enderecoTailscale = ''
export const defineEnderecoTailscale = (e: string) => {
  enderecoTailscale = e
}

function portaLivre(preferida: number): Promise<number> {
  const tenta = (p: number) =>
    new Promise<number>((ok, falha) => {
      const s = createServer()
      s.once('error', falha)
      s.listen(p, '127.0.0.1', () => {
        const q = (s.address() as { port: number }).port
        s.close(() => ok(q))
      })
    })
  return tenta(preferida).catch(() => tenta(0))
}

let pathCache = ''
export function pathDoTerminal(): Promise<string> {
  if (pathCache) return Promise.resolve(pathCache)
  if (process.platform === 'win32') {
    pathCache = process.env.PATH ?? ''
    return Promise.resolve(pathCache)
  }
  const extras = [
    '/opt/homebrew/bin',
    '/opt/homebrew/sbin',
    '/usr/local/bin',
    join(homedir(), '.bun', 'bin'),
    join(homedir(), '.local', 'bin'),
    join(homedir(), '.npm-global', 'bin'),
  ]
  const junta = (...listas: string[]) =>
    [...new Set(listas.flatMap((l) => l.split(delimiter)).filter(Boolean))].join(delimiter)
  return new Promise((ok) => {
    const sh = process.env.SHELL || '/bin/zsh'
    execFile(sh, ['-ilc', 'printf "%s" "$PATH"'], { timeout: 4000 }, (erro, saida) => {
      pathCache = junta(
        erro ? '' : (String(saida).trim().split('\n').pop() ?? ''),
        process.env.PATH ?? '',
        extras.join(delimiter),
      )
      ok(pathCache)
    })
  })
}

async function segredoMestre(): Promise<string | undefined> {
  const guardado = join(app.getPath('userData'), 'segredo.keychain')
  const adhoc =
    process.platform === 'darwin' && (await teamIdDe(join(process.execPath, '..', '..', '..'))) === null
  const fonte = fonteDoSegredo({
    temArquivo: existsSync(join(dados, 'segredo')),
    temKeychain: existsSync(guardado),
    adhoc,
    cofreDisponivel: () => safeStorage.isEncryptionAvailable(),
  })
  if (fonte === 'keychain-ler') return safeStorage.decryptString(readFileSync(guardado))
  if (fonte === 'keychain-novo') {
    const novo = randomBytes(32).toString('base64url')
    writeFileSync(guardado, safeStorage.encryptString(novo), { mode: 0o600 })
    return novo
  }
  if (fonte === 'migrar') {
    try {
      writeFileSync(join(dados, 'segredo'), safeStorage.decryptString(readFileSync(guardado)), {
        mode: 0o600,
      })
      renameSync(guardado, `${guardado}.migrado`)
    } catch (e) {
      console.error('could not migrate the secret from the Keychain; the server creates a new one', e)
    }
  }
  return undefined
}

export async function ligaServidor(aoCair: (erro: string) => void): Promise<string> {
  if (servidor) await paraServidor()
  await limpaOrfaos()
  saindo = false
  mkdirSync(dados, { recursive: true })
  mkdirSync(registros, { recursive: true })
  porta = await portaLivre(porta || PORTA_PREFERIDA)
  const segredo = await segredoMestre()
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: await pathDoTerminal(),
    NODE_ENV: 'production',
    PORT: String(porta),
    HOST: config().alcance.tipo === 'endereco' ? '0.0.0.0' : '127.0.0.1',
    PUBLIC_URL: enderecoPublico(),
    ...(confiaNoProxy(config().alcance.tipo) ? { TRUST_PROXY: 'true' } : {}),
    ENTRAR_NESTE_COMPUTADOR: entradaLocalLigada(config().alcance.tipo) ? 'ligado' : 'desligado',
    ENDERECO_INTERNO: endereco(),
    DATA_DIR: dados,
    APP_TOKEN: tokenDoApp,
    ...(empacotado ? { MAQUINA_BIN: join(recursos, 'servidor', `broto-maquina${exe}`) } : {}),
    WEB_DIR: empacotado ? join(recursos, 'web') : join(raizRepo, 'apps', 'web', 'dist'),
    ...(segredo ? { BROTO_SECRET: segredo } : {}),
  }
  const [cmd, args] = programa('broto-servidor', 'server')
  const log = createWriteStream(join(registros, 'servidor.log'), { flags: 'a' })
  log.write(`\n--- ${new Date().toISOString()} ligando em ${endereco()}\n`)
  const s = spawn(cmd, args, { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  servidor = s
  anota(s.pid)
  s.stdout?.pipe(log, { end: false })
  s.stderr?.pipe(log, { end: false })
  s.on('exit', (codigo, sinal) => {
    tira(s.pid)
    log.write(`--- server exited (code ${codigo}, signal ${sinal})\n`)
    if (servidor === s) servidor = null
    if (saindo) return
    quedas++
    if (quedas > 5) {
      aoCair(tr('server.crashed', { quedas, log: join(registros, 'servidor.log') }))
      return
    }
    setTimeout(() => ligaServidor(aoCair).catch((e) => aoCair((e as Error).message)), 1000 * quedas)
  })
  await esperaPronto(endereco(), ESPERA_DO_SERVIDOR_LOCAL_MS)
  quedas = 0
  return endereco()
}

export async function esperaPronto(base: string, limiteMs = 30_000) {
  const fim = Date.now() + limiteMs
  while (Date.now() < fim) {
    try {
      const r = await fetch(`${base}/api/health`)
      if (r.ok) return
    } catch {}
    if (!servidor) throw new Error(tr('server.noStart'))
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error(tr('server.slow'))
}

export function paraServidor(): Promise<void> {
  saindo = true
  const s = servidor
  if (!s) return Promise.resolve()
  return new Promise((ok) => {
    const prazo = setTimeout(() => {
      s.kill('SIGKILL')
      ok()
    }, 5000)
    s.once('exit', () => {
      clearTimeout(prazo)
      ok()
    })
    s.kill('SIGTERM')
  })
}

export async function sistema<T>(caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(`${endereco()}/api/system/${caminho}`, {
    method: corpo ? 'POST' : 'GET',
    headers: { 'x-broto-app': tokenDoApp, ...(corpo ? { 'content-type': 'application/json' } : {}) },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  if (!r.ok) throw new Error(tr('server.refused', { status: r.status }))
  return (await r.json()) as T
}

export async function ehBroto(base: string, ms = 2500): Promise<string | null> {
  try {
    const r = await fetch(`${base.replace(/\/$/, '')}/api/health`, { signal: AbortSignal.timeout(ms) })
    if (!r.ok) return null
    const j = (await r.json()) as { ok?: boolean; versao?: string }
    return j.ok ? (j.versao ?? 'dev') : null
  } catch {
    return null
  }
}

export async function saudeDoBroto(base: string, ms = 2500): Promise<VersionsHealthServer | null> {
  try {
    const r = await fetch(`${base.replace(/\/$/, '')}/api/health`, { signal: AbortSignal.timeout(ms) })
    if (!r.ok) return null
    const j = (await r.json()) as { ok?: boolean } & VersionsHealthServer
    return j.ok ? j : null
  } catch {
    return null
  }
}
