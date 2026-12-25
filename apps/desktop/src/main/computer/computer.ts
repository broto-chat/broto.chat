import { type ChildProcess, execFile, execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { REFUSED_TOKEN_EXIT } from '@broto/types'
import { moveSecretsToStdin } from '@broto/types/stdinSecrets'
import { app, desktopCapturer, Notification, powerSaveBlocker, shell, systemPreferences } from 'electron'
import { type AppMachine, config, decrypt, moveTokensOutOfVault, save } from '../config/config'
import { tr } from '../i18n'
import { clearOrphans, guardEnvironment, note, program, take, terminalPath } from '../server/localServer'
import { connectKeepingRefusal } from './reconnect'

export type PermissionState = 'sim' | 'nao' | 'talvez'

export interface Permission {
  id: string
  nome: string
  para: string
  estado: PermissionState
  dica?: string
}

export interface Activity {
  em: number
  tipo: 'app' | 'uso' | 'servidor' | 'copia' | 'atualizacao' | 'erro'
  texto: string
  agente?: string
  workspaceId?: string
}

const activity: Activity[] = []
let notifyPage: () => void = () => {}
export const onChange = (f: () => void) => {
  notifyPage = f
}
export function register(a: Omit<Activity, 'em'>) {
  activity.unshift({ ...a, em: Date.now() })
  activity.length = Math.min(activity.length, 300)
  notifyPage()
}
export const recentActivity = () => activity.slice(0, 200)

const MAC_SETTINGS: Record<string, string> = {
  tela: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
  audio: 'x-apple.systempreferences:com.apple.preference.security?Privacy_AudioCapture',
  acessibilidade: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
  disco: 'x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles',
  microfone: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
  notificacoes: 'x-apple.systempreferences:com.apple.preference.notifications',
  login: 'x-apple.systempreferences:com.apple.preferences.users',
}

const status = (s: string): PermissionState =>
  s === 'granted' ? 'sim' : s === 'not-determined' ? 'talvez' : 'nao'

function hasDisk(): PermissionState {
  try {
    readdirSync(join(homedir(), 'Library', 'Safari'))
    return 'sim'
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'talvez' : 'nao'
  }
}

const soundHelper = () => join(process.resourcesPath ?? '', 'broto-som')

let readAudio: { em: number; estado: PermissionState | null } | null = null
function hasSystemAudio(fresco = false): PermissionState | null {
  if (!fresco && readAudio && Date.now() - readAudio.em < 10_000) return readAudio.estado
  const bin = soundHelper()
  let state: PermissionState | null = null
  if (existsSync(bin))
    try {
      const r = execFileSync(bin, ['--permissao'], { timeout: 2000, encoding: 'utf8' }).trim()
      state = r === 'permitido' ? 'sim' : r === 'negado' ? 'nao' : 'talvez'
    } catch {
      state = null
    }
  readAudio = { em: Date.now(), estado: state }
  return state
}

function systemAudioProof(): Promise<void> {
  return new Promise((ok) => {
    const bin = soundHelper()
    if (!existsSync(bin)) return ok()
    const p = spawn(bin, [], { stdio: 'pipe' })
    p.on('error', () => ok())
    p.on('exit', () => ok())
    p.stdin.write('{"tipo":"comeca"}\n')
    setTimeout(() => {
      p.stdin.write('{"tipo":"encerra"}\n')
      p.stdin.end()
      setTimeout(() => p.kill(), 1500)
    }, 2500)
  })
}

let tools: { nome: string; caminho: string | null }[] = []
const PROGRAMS = [
  'claude',
  'codex',
  'git',
  'gh',
  'node',
  'bun',
  'python3',
  'ollama',
  'docker',
  'tailscale',
  'xdotool',
  'import',
]

export async function updateTools() {
  const path = await terminalPath()
  const find = (p: string) =>
    new Promise<string | null>((ok) =>
      execFile(
        process.platform === 'win32' ? 'where' : 'which',
        [p],
        { env: { ...process.env, PATH: path } },
        (e, s) => ok(e ? null : String(s).trim().split(/\r?\n/)[0] || null),
      ),
    )
  const list = PROGRAMS.filter((p) => process.platform === 'linux' || !['xdotool', 'import'].includes(p))
  tools = await Promise.all(list.map(async (name) => ({ nome: name, caminho: await find(name) })))
  return tools
}
export const knownTools = () => tools

export function permissions(): Permission[] {
  const audio = process.platform === 'darwin' ? hasSystemAudio() : null
  if (process.platform === 'darwin')
    return [
      {
        id: 'tela',
        nome: tr('perm.tela.nome'),
        para: tr('perm.tela.para'),
        estado: status(systemPreferences.getMediaAccessStatus('screen')),
      },
      {
        id: 'acessibilidade',
        nome: tr('perm.acess.nome'),
        para: tr('perm.acess.para'),
        estado: systemPreferences.isTrustedAccessibilityClient(false) ? 'sim' : 'nao',
      },
      {
        id: 'disco',
        nome: tr('perm.disco.nome'),
        para: tr('perm.disco.para'),
        estado: hasDisk(),
      },
      {
        id: 'notificacoes',
        nome: tr('perm.notif.nome'),
        para: tr('perm.notif.para'),
        estado: Notification.isSupported() ? 'talvez' : 'nao',
      },
      {
        id: 'microfone',
        nome: tr('perm.mic.nome'),
        para: tr('perm.mic.para'),
        estado: status(systemPreferences.getMediaAccessStatus('microphone')),
      },
      ...(audio
        ? [
            {
              id: 'audio',
              nome: tr('perm.audio.nome'),
              para: tr('perm.audio.para'),
              estado: audio,
            },
          ]
        : []),
    ]
  if (process.platform === 'linux') {
    const x11 = Boolean(process.env.DISPLAY) && process.env.XDG_SESSION_TYPE !== 'wayland'
    const has = (n: string) => Boolean(tools.find((f) => f.nome === n)?.caminho)
    return [
      {
        id: 'x11',
        nome: tr('perm.x11.nome'),
        para: tr('perm.x11.para'),
        estado: x11 ? 'sim' : 'nao',
        ...(x11 ? {} : { dica: tr('perm.x11.dica') }),
      },
      {
        id: 'xdotool',
        nome: tr('perm.xdo.nome'),
        para: tr('perm.xdo.para'),
        estado: has('xdotool') && has('import') ? 'sim' : 'nao',
        dica: 'sudo apt install xdotool imagemagick',
      },
    ]
  }
  return []
}

export async function requestPermission(id: string) {
  if (process.platform !== 'darwin') return
  if (id === 'tela') {
    await desktopCapturer
      .getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } })
      .catch(() => {})
    if (systemPreferences.getMediaAccessStatus('screen') !== 'granted')
      await shell.openExternal(MAC_SETTINGS.tela as string)
  } else if (id === 'acessibilidade') {
    if (!systemPreferences.isTrustedAccessibilityClient(true))
      await shell.openExternal(MAC_SETTINGS.acessibilidade as string)
  } else if (id === 'microfone') {
    const ok = await systemPreferences.askForMediaAccess('microphone')
    if (!ok) await shell.openExternal(MAC_SETTINGS.microfone as string)
  } else if (id === 'audio') {
    await systemAudioProof()
    if (hasSystemAudio(true) !== 'sim') await shell.openExternal(MAC_SETTINGS.audio as string)
  } else if (id === 'notificacoes') {
    new Notification({ title: 'broto.chat', body: tr('perm.notif.test') }).show()
  } else if (MAC_SETTINGS[id]) await shell.openExternal(MAC_SETTINGS[id] as string)
  register({
    tipo: 'app',
    texto: tr('perm.log.asked', { nome: permissions().find((p) => p.id === id)?.nome ?? id }),
  })
}

export const openSystemSettings = (id: string) =>
  process.platform === 'darwin' && MAC_SETTINGS[id]
    ? shell.openExternal(MAC_SETTINGS[id] as string)
    : undefined

const connectors = new Map<string, ChildProcess>()
const lastUsage = new Map<string, { agente: string; acao: string; em: number }>()
const key = (m: Pick<AppMachine, 'servidor' | 'workspaceId'>) => `${m.servidor}|${m.workspaceId}`
const computerRoot = () => join(app.getPath('userData'), 'computador')

export function inUsage() {
  const now = Date.now()
  return [...lastUsage.entries()]
    .filter(([, u]) => now - u.em < 15_000)
    .map(([k, u]) => ({ workspaceId: k.split('|')[1] as string, ...u }))
}

export async function enableConnector(m: AppMachine) {
  disableConnector(m)
  const root = computerRoot()
  mkdirSync(root, { recursive: true })
  const [cmd, base] = program('broto-maquina', 'maquina')
  const { env, input } = moveSecretsToStdin({
    ...process.env,
    PATH: await terminalPath(),
    ...guardEnvironment(),
    BROTO_TOKEN: decrypt(m.token),
  })
  const p = spawn(cmd, [...base, '--servidor', m.servidor, '--raiz', root, '--computador'], {
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  })
  p.stdin?.on('error', () => {})
  p.stdin?.end(input)
  connectors.set(key(m), p)
  note(p.pid)
  const lines = createInterface({ input: p.stdout as NodeJS.ReadableStream })
  lines.on('line', (l) => {
    if (!l.startsWith('@uso ')) return
    try {
      const u = JSON.parse(l.slice(5)) as { agente: string; acao: string; em: number }
      lastUsage.set(key(m), u)
      register({ tipo: 'uso', texto: u.acao, agente: u.agente, workspaceId: m.workspaceId })
    } catch {}
  })
  p.stderr?.on('data', (d) => {
    const t = String(d).trim()
    if (t)
      register({
        tipo: 'erro',
        texto: tr('machine.log.output', { nome: m.workspaceNome, texto: t.slice(0, 200) }),
      })
  })
  p.on('exit', (code) => {
    take(p.pid)
    if (connectors.get(key(m)) !== p) return
    connectors.delete(key(m))
    if (code === REFUSED_TOKEN_EXIT) {
      lastUsage.delete(key(m))
      save({ maquinas: config().maquinas.map((x) => (key(x) === key(m) ? { ...x, recusada: true } : x)) })
      register({ tipo: 'erro', texto: tr('machine.log.refused', { nome: m.workspaceNome }) })
      return
    }
    register({
      tipo: 'app',
      texto: tr('machine.log.stopped', { nome: m.workspaceNome, codigo: code ?? '?' }),
    })
    setTimeout(() => {
      const current = config().maquinas.find((x) => key(x) === key(m))
      if (current?.ligada && !connectors.has(key(m))) enableConnector(current).catch(() => {})
    }, 10_000)
  })
  register({ tipo: 'app', texto: tr('machine.log.allowed', { nome: m.workspaceNome }) })
}

export function disableConnector(m: Pick<AppMachine, 'servidor' | 'workspaceId'>) {
  const p = connectors.get(key(m))
  connectors.delete(key(m))
  lastUsage.delete(key(m))
  p?.kill()
}

export const enabledConnector = (m: AppMachine) => connectors.has(key(m))

export async function enableSavedMachines() {
  await clearOrphans()
  await moveTokensOutOfVault()
  for (const m of config().maquinas) if (m.ligada && !m.recusada) await enableConnector(m).catch(() => {})
}

export function pendingCount(permissionSet: Permission[], server: string) {
  const { maquinas } = config()
  const refused = maquinas.filter((m) => m.servidor === server && m.recusada).length
  if (!maquinas.some((m) => m.ligada)) return refused
  const missing = permissionSet.filter((p) => p.estado === 'nao' && !['disco', 'microfone'].includes(p.id))
  return refused + missing.length
}

export function toAll() {
  const ms = config().maquinas.map((m) => ({ ...m, ligada: false }))
  for (const m of ms) disableConnector(m)
  save({ maquinas: ms })
  register({ tipo: 'app', texto: tr('machine.log.stoppedByYou') })
}

function storeMachine(m: AppMachine) {
  const other = config().maquinas.filter((x) => key(x) !== key(m))
  save({ maquinas: [...other, m] })
}

export function saveMachine(m: AppMachine) {
  if (m.ligada) {
    const wasRefused = Boolean(config().maquinas.find((x) => key(x) === key(m))?.recusada)
    return connectKeepingRefusal(m, wasRefused, storeMachine, enableConnector)
  }
  storeMachine(m)
  disableConnector(m)
  return Promise.resolve()
}

export function forgetMachine(server: string, workspaceId: string) {
  disableConnector({ servidor: server, workspaceId })
  save({ maquinas: config().maquinas.filter((x) => key(x) !== key({ servidor: server, workspaceId })) })
}

export const endConnectors = () => {
  for (const p of connectors.values()) p.kill()
  connectors.clear()
}

let block: number | null = null
export function preventSleep(working: boolean) {
  const wants = config().naoDormir && (working || inUsage().length > 0)
  if (wants && block === null) block = powerSaveBlocker.start('prevent-app-suspension')
  else if (!wants && block !== null) {
    powerSaveBlocker.stop(block)
    block = null
  }
}
export const awake = () => block !== null
