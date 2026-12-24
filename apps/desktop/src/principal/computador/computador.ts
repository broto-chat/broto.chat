import { type ChildProcess, execFile, execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { app, desktopCapturer, Notification, powerSaveBlocker, shell, systemPreferences } from 'electron'
import { config, decifra, type MaquinaDoApp, salva } from '../config/config'
import { tr } from '../i18n'
import { anota, limpaOrfaos, pathDoTerminal, programa, tira } from '../servidor/servidorLocal'
import { depoisDeSair } from './religaConector'

export type EstadoPermissao = 'sim' | 'nao' | 'talvez'

export interface Permissao {
  id: string
  nome: string
  para: string
  estado: EstadoPermissao
  dica?: string
}

export interface Atividade {
  em: number
  tipo: 'app' | 'uso' | 'servidor' | 'copia' | 'atualizacao' | 'erro'
  texto: string
  agente?: string
  workspaceId?: string
}

const atividade: Atividade[] = []
let avisaPagina: () => void = () => {}
export const aoMudar = (f: () => void) => {
  avisaPagina = f
}
export function registra(a: Omit<Atividade, 'em'>) {
  atividade.unshift({ ...a, em: Date.now() })
  atividade.length = Math.min(atividade.length, 300)
  avisaPagina()
}
export const atividadeRecente = () => atividade.slice(0, 200)

const MAC_AJUSTES: Record<string, string> = {
  tela: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
  audio: 'x-apple.systempreferences:com.apple.preference.security?Privacy_AudioCapture',
  acessibilidade: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
  disco: 'x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles',
  microfone: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
  notificacoes: 'x-apple.systempreferences:com.apple.preference.notifications',
  login: 'x-apple.systempreferences:com.apple.preferences.users',
}

const status = (s: string): EstadoPermissao =>
  s === 'granted' ? 'sim' : s === 'not-determined' ? 'talvez' : 'nao'

function temDisco(): EstadoPermissao {
  try {
    readdirSync(join(homedir(), 'Library', 'Safari'))
    return 'sim'
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'talvez' : 'nao'
  }
}

const ajudanteSom = () => join(process.resourcesPath ?? '', 'broto-som')

let audioLido: { em: number; estado: EstadoPermissao | null } | null = null
function temAudioDoSistema(fresco = false): EstadoPermissao | null {
  if (!fresco && audioLido && Date.now() - audioLido.em < 10_000) return audioLido.estado
  const bin = ajudanteSom()
  let estado: EstadoPermissao | null = null
  if (existsSync(bin))
    try {
      const r = execFileSync(bin, ['--permissao'], { timeout: 2000, encoding: 'utf8' }).trim()
      estado = r === 'permitido' ? 'sim' : r === 'negado' ? 'nao' : 'talvez'
    } catch {
      estado = null
    }
  audioLido = { em: Date.now(), estado }
  return estado
}

function provaAudioDoSistema(): Promise<void> {
  return new Promise((ok) => {
    const bin = ajudanteSom()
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

let ferramentas: { nome: string; caminho: string | null }[] = []
const PROGRAMAS = [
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

export async function atualizaFerramentas() {
  const path = await pathDoTerminal()
  const acha = (p: string) =>
    new Promise<string | null>((ok) =>
      execFile(
        process.platform === 'win32' ? 'where' : 'which',
        [p],
        { env: { ...process.env, PATH: path } },
        (e, s) => ok(e ? null : String(s).trim().split(/\r?\n/)[0] || null),
      ),
    )
  const lista = PROGRAMAS.filter((p) => process.platform === 'linux' || !['xdotool', 'import'].includes(p))
  ferramentas = await Promise.all(lista.map(async (nome) => ({ nome, caminho: await acha(nome) })))
  return ferramentas
}
export const ferramentasConhecidas = () => ferramentas

export function permissoes(): Permissao[] {
  const audio = process.platform === 'darwin' ? temAudioDoSistema() : null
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
        estado: temDisco(),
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
    const tem = (n: string) => Boolean(ferramentas.find((f) => f.nome === n)?.caminho)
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
        estado: tem('xdotool') && tem('import') ? 'sim' : 'nao',
        dica: 'sudo apt install xdotool imagemagick',
      },
    ]
  }
  return []
}

export async function pedePermissao(id: string) {
  if (process.platform !== 'darwin') return
  if (id === 'tela') {
    await desktopCapturer
      .getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } })
      .catch(() => {})
    if (systemPreferences.getMediaAccessStatus('screen') !== 'granted')
      await shell.openExternal(MAC_AJUSTES.tela as string)
  } else if (id === 'acessibilidade') {
    if (!systemPreferences.isTrustedAccessibilityClient(true))
      await shell.openExternal(MAC_AJUSTES.acessibilidade as string)
  } else if (id === 'microfone') {
    const ok = await systemPreferences.askForMediaAccess('microphone')
    if (!ok) await shell.openExternal(MAC_AJUSTES.microfone as string)
  } else if (id === 'audio') {
    await provaAudioDoSistema()
    if (temAudioDoSistema(true) !== 'sim') await shell.openExternal(MAC_AJUSTES.audio as string)
  } else if (id === 'notificacoes') {
    new Notification({ title: 'broto.chat', body: tr('perm.notif.test') }).show()
  } else if (MAC_AJUSTES[id]) await shell.openExternal(MAC_AJUSTES[id] as string)
  registra({
    tipo: 'app',
    texto: tr('perm.log.asked', { nome: permissoes().find((p) => p.id === id)?.nome ?? id }),
  })
}

export const abreAjustesDoSistema = (id: string) =>
  process.platform === 'darwin' && MAC_AJUSTES[id] ? shell.openExternal(MAC_AJUSTES[id] as string) : undefined

const conectores = new Map<string, ChildProcess>()
const ultimoUso = new Map<string, { agente: string; acao: string; em: number }>()
const chave = (m: Pick<MaquinaDoApp, 'servidor' | 'workspaceId'>) => `${m.servidor}|${m.workspaceId}`
const raizComputador = () => join(app.getPath('userData'), 'computador')

export function emUso() {
  const agora = Date.now()
  return [...ultimoUso.entries()]
    .filter(([, u]) => agora - u.em < 15_000)
    .map(([k, u]) => ({ workspaceId: k.split('|')[1] as string, ...u }))
}

export async function ligaConector(m: MaquinaDoApp) {
  desligaConector(m)
  const raiz = raizComputador()
  mkdirSync(raiz, { recursive: true })
  const [cmd, base] = programa('broto-maquina', 'maquina')
  const p = spawn(cmd, [...base, '--servidor', m.servidor, '--raiz', raiz, '--computador'], {
    env: { ...process.env, PATH: await pathDoTerminal(), BROTO_TOKEN: decifra(m.token) },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  conectores.set(chave(m), p)
  anota(p.pid)
  const linhas = createInterface({ input: p.stdout as NodeJS.ReadableStream })
  linhas.on('line', (l) => {
    if (!l.startsWith('@uso ')) return
    try {
      const u = JSON.parse(l.slice(5)) as { agente: string; acao: string; em: number }
      ultimoUso.set(chave(m), u)
      registra({ tipo: 'uso', texto: u.acao, agente: u.agente, workspaceId: m.workspaceId })
    } catch {}
  })
  p.stderr?.on('data', (d) => {
    const t = String(d).trim()
    if (t)
      registra({
        tipo: 'erro',
        texto: tr('machine.log.output', { nome: m.workspaceNome, texto: t.slice(0, 200) }),
      })
  })
  p.on('exit', (codigo) => {
    tira(p.pid)
    if (conectores.get(chave(m)) !== p) return
    conectores.delete(chave(m))
    const { recusada, religaEm } = depoisDeSair(codigo)
    registra(
      recusada
        ? { tipo: 'erro', texto: tr('machine.log.refused', { nome: m.workspaceNome }) }
        : {
            tipo: 'app',
            texto: tr('machine.log.stopped', { nome: m.workspaceNome, codigo: codigo ?? '?' }),
          },
    )
    if (religaEm === null) return
    setTimeout(() => {
      const atual = config().maquinas.find((x) => chave(x) === chave(m))
      if (atual?.ligada && !conectores.has(chave(m))) ligaConector(atual).catch(() => {})
    }, religaEm)
  })
  registra({ tipo: 'app', texto: tr('machine.log.allowed', { nome: m.workspaceNome }) })
}

export function desligaConector(m: Pick<MaquinaDoApp, 'servidor' | 'workspaceId'>) {
  const p = conectores.get(chave(m))
  conectores.delete(chave(m))
  ultimoUso.delete(chave(m))
  p?.kill()
}

export const conectorLigado = (m: MaquinaDoApp) => conectores.has(chave(m))

export async function ligaMaquinasSalvas() {
  await limpaOrfaos()
  for (const m of config().maquinas) if (m.ligada) await ligaConector(m).catch(() => {})
}

export function paraTodas() {
  const ms = config().maquinas.map((m) => ({ ...m, ligada: false }))
  for (const m of ms) desligaConector(m)
  salva({ maquinas: ms })
  registra({ tipo: 'app', texto: tr('machine.log.stoppedByYou') })
}

export function guardaMaquina(m: MaquinaDoApp) {
  const outras = config().maquinas.filter((x) => chave(x) !== chave(m))
  salva({ maquinas: [...outras, m] })
  if (m.ligada) return ligaConector(m)
  desligaConector(m)
  return Promise.resolve()
}

export function esqueceMaquina(servidor: string, workspaceId: string) {
  desligaConector({ servidor, workspaceId })
  salva({ maquinas: config().maquinas.filter((x) => chave(x) !== chave({ servidor, workspaceId })) })
}

export const encerraConectores = () => {
  for (const p of conectores.values()) p.kill()
  conectores.clear()
}

let bloqueio: number | null = null
export function naoDorme(trabalhando: boolean) {
  const quer = config().naoDormir && (trabalhando || emUso().length > 0)
  if (quer && bloqueio === null) bloqueio = powerSaveBlocker.start('prevent-app-suspension')
  else if (!quer && bloqueio !== null) {
    powerSaveBlocker.stop(bloqueio)
    bloqueio = null
  }
}
export const acordado = () => bloqueio !== null
