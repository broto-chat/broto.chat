import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, hostname } from 'node:os'
import { join } from 'node:path'
import {
  ACCESS_WAYS,
  type AppScope,
  type AppSettings,
  type ComputerState,
  INSTALL_SERVER,
  installCommand,
  installInstructions,
} from '@broto/types'
import { versionNotice } from '@broto/types/versions'
import {
  app,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  dialog,
  type IpcMainInvokeEvent,
  ipcMain,
  Menu,
  Notification,
  nativeImage,
  powerMonitor,
  screen,
  session,
  shell,
  Tray,
} from 'electron'
import {
  awake,
  enabledConnector,
  enableSavedMachines,
  endConnectors,
  forgetMachine,
  inUsage,
  knownTools,
  onChange,
  openSystemSettings,
  permissions,
  preventSleep,
  recentActivity,
  register,
  requestPermission,
  saveMachine,
  toAll,
  updateTools,
} from '../computer/computer'
import { cipher, config, copyHour, save } from '../config/config'
import { knownServers, normalize, remember } from '../config/servers'
import { currentLocale, setLanguage, tr, translatePlural } from '../i18n'
import {
  createNotchBridge,
  enabledNotch,
  type NotchBridge,
  questionHasNotch,
  takesNotchAction,
} from '../notch/notch'
import { AssinanteNotch } from '../notch/notchEvents'
import { MeetingInNotch, type PageAction, type PageState } from '../notch/notchMeeting'
import { NOTCH_SCALE, screenIds, screenMessages, validScreens } from '../notch/notchScreens'
import { NotchServer } from '../notch/notchServer'
import { windowProcess } from '../notch/notchWindow'
import { SystemSound } from '../notch/systemSound'
import { allowedFolder } from '../security/paths'
import { copies, copyFolder, copyNow, restore, scheduleCopies } from '../server/copies'
import {
  address,
  brotoHealth,
  data,
  enableServer,
  isBroto,
  PREFERRED_PORT,
  publicAddress,
  records,
  resources,
  running,
  setTailscaleAddress,
  system,
  toServer,
} from '../server/localServer'
import {
  DOWNLOAD_TAILSCALE,
  disableTailscale,
  enableTailscale,
  networkServers,
  tailscaleState,
} from '../server/scope'
import * as atualiza from '../update/update'
import { adjustUpdate } from '../update/versions'
import { isStartPage } from './startPage'

const NAME = 'broto.chat'
const CLOUD = process.env.BROTO_NUVEM ?? 'https://nuvem.broto.chat'
const mac = process.platform === 'darwin'

app.setName(NAME)
if (!app.requestSingleInstanceLock()) app.quit()

const appFolder = app.getAppPath()
let janela: BrowserWindow | null = null
let tray: Tray | null = null
let leaving = false
let startError = ''

function origin(): string {
  const c = config()
  return c.modo === 'local' ? address() : c.endereco.replace(/\/$/, '')
}
const PAGE_PERMISSIONS: string[] = [
  'media',
  'display-capture',
  'notifications',
  'clipboard-sanitized-write',
  'fullscreen',
]

const ofOrigin = (url: string) => {
  const o = origin()
  return Boolean(o) && (url === o || url.startsWith(`${o}/`))
}

const background = '#0e0e0e'
const withBar = mac
  ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 16, y: 22 } }
  : { autoHideMenuBar: true }
const icon = () => nativeImage.createFromPath(join(resources, 'icon.png'))

const startPage = () => join(resources, 'start', 'index.html')
const isStart = (url: string) => isStartPage(url, startPage())
const inStart = () => Boolean(janela && !janela.isDestroyed() && isStart(janela.webContents.getURL()))

function createWindow(size: { width: number; height: number }) {
  const j = new BrowserWindow({
    ...size,
    title: NAME,
    show: false,
    backgroundColor: background,
    icon: icon(),
    ...withBar,
    webPreferences: {
      preload: join(appFolder, 'dist', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  })
  j.once('ready-to-show', () => j.show())
  j.webContents.setWindowOpenHandler(({ url }) => {
    if (!inStart() && ofOrigin(url)) return { action: 'allow' }
    if (/^https?:|^mailto:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  j.webContents.on('will-navigate', (e, url) => {
    if (inStart()) return e.preventDefault()
    if (ofOrigin(url) || url.startsWith('file:')) return
    if (/^https:/.test(url)) return
    e.preventDefault()
  })
  j.webContents.on('did-navigate', (_e, url) => followWorkspace(url))
  j.webContents.on('did-navigate-in-page', (_e, url) => followWorkspace(url))
  j.on('close', (e) => {
    if (leaving || !config().modo) return
    e.preventDefault()
    j.hide()
  })
  j.on('closed', () => {
    janela = null
    if (!leaving && !config().modo) app.quit()
  })
  janela = j
  return j
}

function openStart(error = '') {
  startError = error
  const fresh = !janela
  const j = janela ?? createWindow({ width: 1120, height: 760 })
  j.setMinimumSize(720, 560)
  if (fresh) {
    j.loadFile(startPage())
    return
  }
  if (inStart()) j.webContents.reload()
  else j.loadFile(startPage())
  if (j.isMinimized()) j.restore()
  j.show()
}

function openWindow() {
  if (!config().modo) return openStart()
  if (janela && !inStart()) {
    if (janela.isMinimized()) janela.restore()
    janela.show()
    janela.focus()
    return
  }
  const j = janela ?? createWindow({ width: 1320, height: 860 })
  j.setMinimumSize(760, 520)
  if (origin()) j.loadURL(origin())
  else j.loadFile(join(resources, 'start', 'loading.html'))
  if (j.isVisible()) j.focus()
}

const load = () => {
  if (janela && origin() && !inStart()) janela.loadURL(origin())
}

async function enable() {
  const c = config()
  if (c.modo === 'local') {
    if (c.alcance.tipo === 'tailscale' || c.alcance.tipo === 'funnel') {
      const t = await tailscaleState()
      if (t.nome) setTailscaleAddress(`https://${t.nome}`)
    }
    await enableServer((error) => {
      register({ tipo: 'erro', texto: error })
      dialog.showErrorBox(tr('app.stopped'), error)
    })
    register({ tipo: 'servidor', texto: tr('app.log.serverOn', { endereco: address() }) })
  } else if (c.modo) {
    const version = await isBroto(c.endereco, 8000)
    if (!version) throw new Error(tr('app.unreachable', { endereco: c.endereco }))
    register({ tipo: 'app', texto: tr('app.log.connected', { endereco: c.endereco }) })
    const notice = versionNotice(app.getVersion(), (await brotoHealth(c.endereco, 8000)) ?? {})
    if (notice) {
      register({ tipo: 'erro', texto: notice.texto })
      void dialog.showMessageBox({
        type: 'warning',
        title: notice.quem === 'app' ? tr('app.needsUpdate') : tr('app.serverNeedsUpdate'),
        message: notice.texto,
      })
    }
  }
  load()
  await enableSavedMachines()
  atualiza.confirma()
  updateTray()
}

async function restartServer() {
  if (config().modo !== 'local') return
  await toServer()
  await enableServer((error) => dialog.showErrorBox(tr('app.stopped'), error))
  register({ tipo: 'servidor', texto: tr('app.log.serverRestarted') })
  load()
}

async function swapMode() {
  endConnectors()
  await toServer()
  save({ modo: null })
  openStart()
  updateTray()
}

let trocando = false
async function swapServer(target: unknown): Promise<{ ok: boolean; erro?: string }> {
  if (typeof target !== 'string' || !target.trim()) return { ok: false, erro: tr('app.pickTarget') }
  if (trocando) return { ok: false, erro: tr('app.switching') }
  const c = config()
  const local = target === 'local'
  const e = local ? '' : normalize(target.slice(0, 300))
  if (local ? c.modo === 'local' : c.modo === 'servidor' && c.endereco === e) return { ok: true }
  if (!local && !(await isBroto(e, 8000))) return { ok: false, erro: tr('app.notFound', { e }) }
  trocando = true
  const before = { modo: c.modo, endereco: c.endereco }
  try {
    endConnectors()
    if (!local) await toServer()
    save(local ? { modo: 'local' } : { modo: 'servidor', endereco: e, servidores: remember(c.servidores, e) })
    register({ tipo: 'app', texto: local ? tr('app.log.switchedLocal') : tr('app.log.switched', { e }) })
    await enable()
    return { ok: true }
  } catch (x) {
    register({ tipo: 'erro', texto: (x as Error).message })
    endConnectors()
    if (local) await toServer()
    save(before)
    await enable().catch(() => {})
    return { ok: false, erro: local ? tr('app.localNoStart') : (x as Error).message }
  } finally {
    trocando = false
    updateTray()
  }
}

function appServers() {
  const c = config()
  return {
    atual: c.modo === 'local' ? 'local' : c.modo === 'servidor' ? c.endereco : null,
    lista: knownServers(c),
  }
}

function openOnEnable(): boolean {
  if (process.platform === 'linux')
    return existsSync(join(homedir(), '.config', 'autostart', 'broto.chat.desktop'))
  return app.getLoginItemSettings().openAtLogin
}
function changeOpenOnEnable(enabled: boolean) {
  if (process.platform === 'linux') {
    const file = join(homedir(), '.config', 'autostart', 'broto.chat.desktop')
    if (!enabled) return rmSync(file, { force: true })
    mkdirSync(join(homedir(), '.config', 'autostart'), { recursive: true })
    writeFileSync(
      file,
      `[Desktop Entry]\nType=Application\nName=broto.chat\nExec="${process.execPath}" --escondido\nX-GNOME-Autostart-enabled=true\n`,
    )
    return
  }
  app.setLoginItemSettings({ openAtLogin: enabled, args: ['--escondido'] })
}
const openHidden = () => app.getLoginItemSettings().wasOpenedAtLogin || process.argv.includes('--escondido')

function updateTray() {
  if (!tray) {
    const image = nativeImage.createFromPath(join(resources, mac ? 'trayTemplate.png' : 'icon.png'))
    if (mac) image.setTemplateImage(true)
    tray = new Tray(mac ? image : image.resize({ width: 16, height: 16 }))
    tray.setToolTip(NAME)
    if (!mac) tray.on('click', () => openWindow())
  }
  const c = config()
  const using = inUsage()
  const where =
    c.modo === 'local'
      ? `${tr('tray.thisComputer')} · ${running() ? tr('tray.on') : tr('tray.off')}`
      : c.modo
        ? tr('tray.at', { endereco: c.endereco.replace(/^https?:\/\//, '') })
        : tr('tray.pick')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: where, enabled: false },
      ...(using.length
        ? [
            {
              label: translatePlural('tray.agentsUsing', using.length),
              enabled: false,
            },
            {
              label: tr('tray.stopAgents'),
              click: () => {
                toAll()
                updateTray()
              },
            },
          ]
        : []),
      { type: 'separator' },
      { label: tr('tray.open'), click: () => openWindow() },
      { label: tr('tray.pc'), enabled: c.modo !== null, click: () => go('ajustes/computador') },
      { label: tr('tray.web'), enabled: Boolean(origin()), click: () => shell.openExternal(origin()) },
      { type: 'separator' },
      {
        label: mac ? tr('tray.loginMac') : tr('tray.loginPc'),
        type: 'checkbox',
        checked: openOnEnable(),
        click: (item) => {
          changeOpenOnEnable(item.checked)
          updateTray()
        },
      },
      ...(c.modo === 'local' || c.modo === 'servidor'
        ? [
            {
              label: tr('tray.goTo'),
              submenu: [
                { label: tr('tray.thisComputerShort'), value: 'local' },
                ...knownServers(c).map((e) => ({ label: e.replace(/^https?:\/\//, ''), value: e })),
              ].map((o) => ({
                label: o.label,
                type: 'radio' as const,
                checked: appServers().atual === o.value,
                click: () => {
                  void swapServer(o.value).then((r) => {
                    if (!r.ok && r.erro) dialog.showErrorBox(tr('tray.switchFailed'), r.erro)
                  })
                },
              })),
            },
          ]
        : []),
      { label: tr('tray.switchWhere'), click: () => swapMode() },
      { type: 'separator' },
      { label: tr('menu.quit'), accelerator: mac ? 'Command+Q' : 'Ctrl+Q', click: () => app.quit() },
    ]),
  )
}

function go(route: string) {
  openWindow()
  janela?.webContents.executeJavaScript(
    `window.dispatchEvent(new CustomEvent('broto:ir', { detail: ${JSON.stringify(route)} }))`,
  )
}

function buildMenu() {
  const help = [
    { label: tr('tray.web'), click: () => origin() && shell.openExternal(origin()) },
    { label: tr('tray.showData'), click: () => shell.openPath(data) },
    { label: tr('tray.showLog'), click: () => shell.openPath(join(records, 'servidor.log')) },
  ]
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(mac
        ? [
            {
              label: NAME,
              submenu: [
                { role: 'about' as const, label: tr('menu.about') },
                { type: 'separator' as const },
                { label: tr('menu.settings'), accelerator: 'Command+,', click: () => go('ajustes') },
                { label: tr('tray.pc'), click: () => go('ajustes/computador') },
                { type: 'separator' as const },
                { role: 'hide' as const, label: tr('menu.hide') },
                { role: 'hideOthers' as const, label: tr('menu.hideOthers') },
                { role: 'unhide' as const, label: tr('menu.showAll') },
                { type: 'separator' as const },
                { role: 'quit' as const, label: tr('menu.quit') },
              ],
            },
          ]
        : [
            {
              label: tr('menu.file'),
              submenu: [
                { label: tr('menu.settings'), accelerator: 'Ctrl+,', click: () => go('ajustes') },
                { label: tr('tray.pc'), click: () => go('ajustes/computador') },
                { type: 'separator' as const },
                { role: 'quit' as const, label: tr('menu.quitShort') },
              ],
            },
          ]),
      {
        label: tr('menu.edit'),
        submenu: [
          { role: 'undo', label: tr('menu.undo') },
          { role: 'redo', label: tr('menu.redo') },
          { type: 'separator' },
          { role: 'cut', label: tr('menu.cut') },
          { role: 'copy', label: tr('menu.copy') },
          { role: 'paste', label: tr('menu.paste') },
          { role: 'pasteAndMatchStyle', label: tr('menu.pasteMatch') },
          { role: 'selectAll', label: tr('menu.selectAll') },
        ],
      },
      {
        label: tr('menu.view'),
        submenu: [
          { role: 'reload', label: tr('menu.reload') },
          { role: 'toggleDevTools', label: tr('menu.devTools') },
          { type: 'separator' },
          { role: 'resetZoom', label: tr('menu.actualSize') },
          { role: 'zoomIn', label: tr('menu.zoomIn') },
          { role: 'zoomOut', label: tr('menu.zoomOut') },
          { type: 'separator' },
          { role: 'togglefullscreen', label: tr('menu.fullscreen') },
        ],
      },
      {
        label: tr('menu.window'),
        submenu: [
          { role: 'minimize', label: tr('menu.minimize') },
          { role: 'zoom', label: 'Zoom' },
          { role: 'close', label: tr('menu.closeWindow') },
        ],
      },
      { role: 'help', label: tr('menu.help'), submenu: help },
    ]),
  )
}

const progress = (p: string) => {
  if (inStart()) janela?.webContents.send('broto:inicio:progresso', p)
}

async function found() {
  const findings: { nome: string; endereco: string; aqui?: boolean }[] = []
  for (const p of [PREFERRED_PORT, 3000]) {
    const e = `http://localhost:${p}`
    if (e !== address() && (await isBroto(e, 800)))
      findings.push({ nome: tr('tray.thisComputerShort'), endereco: e, aqui: true })
  }
  return [...findings, ...(await networkServers().catch(() => []))]
}

function buildInfo(): ComputerState['build'] {
  try {
    const b = JSON.parse(readFileSync(join(app.getAppPath(), 'package.json'), 'utf8')).build
    return typeof b?.commit === 'string' && typeof b?.data === 'string'
      ? { commit: b.commit, data: b.data }
      : undefined
  } catch {
    return undefined
  }
}

const startRequest = (channel: string, f: (...a: never[]) => unknown) =>
  ipcMain.handle(`broto:inicio:${channel}`, async (e, ...args) => {
    if (!janela || e.sender !== janela.webContents || !isStart(e.senderFrame?.url ?? ''))
      throw new Error('request from outside the welcome page')
    return f(...(args as never[]))
  })

startRequest('info', async () => ({
  versao: app.getVersion(),
  nome: hostname().replace(/\.local$/, ''),
  plataforma: process.platform,
  comando: INSTALL_SERVER,
  jeitos: ACCESS_WAYS,
  erro: startError,
  anterior: config().endereco,
  temDados: existsSync(join(data, 'broto.db')),
}))

startRequest('comando', (way: unknown, domain: unknown) => {
  const j = ACCESS_WAYS.find((x) => x.id === way)?.id ?? 'dominio'
  const d = typeof domain === 'string' ? domain.slice(0, 300) : ''
  return { ...installCommand(j, d), instrucoes: installInstructions(j, d) }
})

startRequest('local', async () => {
  try {
    progress('pasta')
    save({ modo: 'local' })
    progress('servidor')
    await enable()
    progress('pronto')
    openWindow()
    return { ok: true }
  } catch (e) {
    save({ modo: null })
    return { ok: false, erro: (e as Error).message }
  }
})

async function enterIn(mode: 'servidor' | 'nuvem', raw: string) {
  const e = normalize(raw)
  if (!(await isBroto(e, 8000)))
    return {
      ok: false,
      erro: mode === 'nuvem' ? tr('app.cloudSoon') : tr('app.notFoundLong', { e }),
    }
  save({
    modo: mode,
    endereco: e,
    ...(mode === 'servidor' ? { servidores: remember(config().servidores, e) } : {}),
  })
  await enable().catch(() => {})
  openWindow()
  return { ok: true }
}

startRequest('entra', (address: string) => enterIn('servidor', String(address)))
startRequest('nuvem', () => enterIn('nuvem', CLOUD))
startRequest('nuvem-aberta', () => isBroto(normalize(CLOUD), 4000).catch(() => false))
startRequest('procura', () => found())
startRequest('copia', (t: string) => clipboard.writeText(String(t)))
startRequest('link', (url: string) => {
  if (/^https:\/\//.test(String(url))) shell.openExternal(String(url))
})

function ofPage(e: IpcMainInvokeEvent) {
  if (!janela || e.sender !== janela.webContents || !ofOrigin(e.senderFrame?.url ?? ''))
    throw new Error('request from outside broto.chat')
}
const handle = (channel: string, f: (...a: never[]) => unknown) =>
  ipcMain.handle(`broto:pc:${channel}`, async (e, ...args) => {
    ofPage(e)
    return f(...(args as never[]))
  })
const attempt = async (f: () => Promise<unknown>) => {
  try {
    const r = await f()
    return { ok: true, ...(r && typeof r === 'object' ? r : {}) }
  } catch (e) {
    return { ok: false, erro: (e as Error).message }
  }
}
const notify = () => janela?.webContents.send('broto:pc:mudou')

handle('entrada-local-bilhete', async () => {
  if (!address()) return null
  try {
    const r = await system<{ bilhete?: unknown }>('local-sign-in', {})
    return typeof r.bilhete === 'string' && r.bilhete ? r.bilhete : null
  } catch {
    return null
  }
})
onChange(() => {
  notify()
  updateTray()
})

async function state(): Promise<ComputerState> {
  const c = config()
  const ts = await tailscaleState()
  const permissionSet = permissions()
  const using = c.maquinas.some((m) => m.ligada)
  return {
    plataforma: process.platform as ComputerState['plataforma'],
    versao: app.getVersion(),
    build: buildInfo(),
    nome: hostname().replace(/\.local$/, ''),
    modo: c.modo ?? 'local',
    endereco: origin(),
    servidor:
      c.modo === 'local'
        ? {
            rodando: running(),
            porta: Number(address().split(':').pop()) || null,
            publico: publicAddress(),
            registro: join(records, 'servidor.log'),
          }
        : null,
    permissoes: permissionSet,
    pendencias: using
      ? permissionSet.filter((p) => p.estado === 'nao' && !['disco', 'microfone'].includes(p.id)).length
      : 0,
    alcance: c.alcance,
    tailscale: { ...ts, download: DOWNLOAD_TAILSCALE },
    abreAoLigar: openOnEnable(),
    copias: { ...c.copias, lista: c.modo === 'local' ? copies() : [] },
    atualizacao: { ...c.atualizacao, baixando: atualiza.baixandoAgora() },
    naoDormir: c.naoDormir,
    acordado: awake(),
    notch: {
      disponivel: hasHelper,
      temNotch: hasNotch(),
      ligado: notchNow(),
      telas: notchScreens(),
      escolhidas: c.notchTelas,
      tamanho: c.notchTamanho ?? 'padrao',
      semChamada: c.appsSemChamada ?? [],
    },
    maquinas: c.maquinas
      .filter((m) => m.servidor === origin())
      .map(({ token: _, ...m }) => ({ ...m, conectada: enabledConnector({ ...m, token: '' }) })),
    emUso: inUsage(),
    ferramentas: knownTools(),
    pastas: appFolders(c.modo === 'local'),
    atividade: recentActivity(),
  }
}

function appFolders(local: boolean) {
  return {
    dados: local ? data : null,
    registros: records,
    copias: copyFolder(),
    agentes: join(app.getPath('userData'), 'computador', 'agentes'),
  }
}

handle('estado', state)
handle('permissao', (id: string) => requestPermission(String(id)).then(notify))
handle('ajustes-sistema', (id: string) => openSystemSettings(String(id)))
function changeSettings(a: AppSettings) {
  const c = config()
  if (typeof a.abreAoLigar === 'boolean') changeOpenOnEnable(a.abreAoLigar)
  save({
    ...(typeof a.naoDormir === 'boolean' ? { naoDormir: a.naoDormir } : {}),
    ...(typeof a.notch === 'boolean' && hasHelper ? { notch: a.notch } : {}),
    ...(a.notchTelas !== undefined ? { notchTelas: validScreens(a.notchTelas) } : {}),
    ...(a.notchTamanho && a.notchTamanho in NOTCH_SCALE ? { notchTamanho: a.notchTamanho } : {}),
    ...(Array.isArray(a.appsSemChamada)
      ? { appsSemChamada: (c.appsSemChamada ?? []).filter((id) => a.appsSemChamada?.includes(id)) }
      : {}),
    ...(a.copias
      ? {
          copias: {
            ...c.copias,
            ...(typeof a.copias.ligadas === 'boolean' ? { ligadas: a.copias.ligadas } : {}),
            ...copyHour(a.copias.hora),
          },
        }
      : {}),
    ...(a.atualizacao ? { atualizacao: adjustUpdate(c.atualizacao, a.atualizacao) } : {}),
  })
  if (typeof a.notch === 'boolean') applyNotch()
  if (a.notchTelas !== undefined || a.notchTamanho) sendScreens()
  notify()
  updateTray()
}
handle('muda', changeSettings)
handle('alcance', (a: AppScope) =>
  attempt(async () => {
    if (config().modo !== 'local') throw new Error(tr('app.localOnly'))
    const before = config().alcance
    if (a.tipo === 'tailscale' || a.tipo === 'funnel') {
      const port = Number(address().split(':').pop())
      if (before.tipo === 'tailscale' || before.tipo === 'funnel') await disableTailscale()
      const e = await enableTailscale(port, a.tipo === 'funnel')
      setTailscaleAddress(e)
      save({ alcance: { tipo: a.tipo } })
      register({
        tipo: 'servidor',
        texto: a.tipo === 'funnel' ? tr('reach.log.funnel', { e }) : tr('reach.log.tailscale', { e }),
      })
    } else if (a.tipo === 'endereco') {
      const e = normalize(a.endereco)
      if (!e.startsWith('https://')) throw new Error(tr('reach.needsHttps'))
      save({ alcance: { tipo: 'endereco', endereco: e } })
      register({ tipo: 'servidor', texto: tr('reach.log.address', { e }) })
    } else {
      save({ alcance: { tipo: 'local' } })
      register({ tipo: 'servidor', texto: tr('reach.log.local') })
    }
    const tsBefore = before.tipo === 'tailscale' || before.tipo === 'funnel'
    if (tsBefore && a.tipo !== 'tailscale' && a.tipo !== 'funnel') await disableTailscale()
    await restartServer()
    notify()
    return { endereco: publicAddress() }
  }),
)
handle('copia', () => attempt(() => copyNow('pedido').then(notify)))
handle('restaura', (path: string) =>
  attempt(async () => {
    if (!copies().some((x) => x.caminho === path)) throw new Error(tr('backup.notHere'))
    const busy = await working().catch(() => false)
    const { response } = await dialog.showMessageBox(janela as BrowserWindow, {
      type: 'warning',
      buttons: [tr('backup.restore'), tr('common.cancel')],
      defaultId: 1,
      cancelId: 1,
      message: tr('backup.restoreAsk'),
      detail: `${tr('backup.restoreDetail')}${busy ? '\n\n' + tr('backup.restoreBusy') : ''}`,
    })
    if (response !== 0) throw new Error('cancelled')
    endConnectors()
    await toServer()
    restore(path)
    await enableServer((error) => dialog.showErrorBox(tr('app.stopped'), error))
    await enableSavedMachines()
    load()
  }),
)
handle('outra-pasta', async () => {
  const r = await dialog.showOpenDialog(janela as BrowserWindow, {
    title: tr('backup.otherFolder'),
    properties: ['openDirectory', 'createDirectory'],
  })
  if (!r.canceled && r.filePaths[0]) save({ copias: { ...config().copias, outraPasta: r.filePaths[0] } })
  notify()
})
handle('procura-atualizacao', async () => {
  try {
    const l = await atualiza.procura({ manual: true })
    notify()
    return { versao: l?.versao ?? null }
  } catch (e) {
    return { versao: null, erro: (e as Error).message }
  }
})
handle('atualiza', () =>
  attempt(async () => {
    const l = await atualiza.procura({ manual: true })
    if (!l) throw new Error(tr('update.latest'))
    await atualiza.instala(l, notify)
  }),
)
handle('tenta-de-novo', (version: string) =>
  attempt(async () => {
    const v = String(version).replace(/^v/, '')
    if (!config().atualizacao.recusadas.includes(v)) throw new Error(tr('update.notRolledBack'))
    atualiza.tentaDeNovo(v)
    const l = await atualiza.procura({ manual: true })
    notify()
    if (!l) throw new Error(tr('update.latest'))
    await atualiza.instala(l, notify)
  }),
)
handle('reinicia', restartServer)
handle(
  'liga-maquina',
  (m: { workspaceId: string; workspaceNome: string; maquinaId: string; token?: string; ligada: boolean }) =>
    attempt(async () => {
      const server = origin()
      const already = config().maquinas.find((x) => x.servidor === server && x.workspaceId === m.workspaceId)
      const token = m.token ? await cipher(String(m.token)) : already?.token
      if (!token) throw new Error(tr('machine.noToken'))
      await saveMachine({
        servidor: server,
        workspaceId: String(m.workspaceId),
        workspaceNome: String(m.workspaceNome).slice(0, 80),
        maquinaId: String(m.maquinaId),
        token,
        ligada: Boolean(m.ligada),
      })
      notify()
    }),
)
handle('esquece-maquina', (workspaceId: string) => {
  forgetMachine(origin(), String(workspaceId))
  notify()
})
handle('para-todas', () => {
  toAll()
  notify()
})
handle('troca-modo', swapMode)
handle('servidores', appServers)
handle('troca-servidor', (target: unknown) => swapServer(target))
handle('abre', (path: unknown) => {
  const allowed = Object.values(appFolders(config().modo === 'local')).filter((p): p is string => Boolean(p))
  const folder = allowedFolder(path, allowed)
  if (folder) return shell.openPath(folder)
  console.warn('[abre] caminho recusado: fora das pastas do app')
})

const notchHelper = join(resources, 'broto-notch')
const notchPage = join(resources, 'notch-web')
const hasHelper = mac
  ? existsSync(notchHelper)
  : process.platform === 'win32' && existsSync(join(notchPage, 'notch.html'))
let hasNotchCache = false
const hasNotch = () => hasNotchCache
let notchBridge: NotchBridge | null = null
let assinanteNotch: AssinanteNotch | null = null

async function inPage(a: PageAction) {
  if (!janela || janela.isDestroyed()) openWindow()
  for (let i = 0; i < 60; i++) {
    const w = janela
    if (w && !w.isDestroyed() && !w.webContents.isLoading()) {
      const ready = await w.webContents.executeJavaScript('Boolean(window.__brotoReuniao)').catch(() => false)
      if (ready) {
        const arg = a.tipo === 'gravar' ? JSON.stringify({ eventoId: a.eventoId, titulo: a.titulo }) : ''
        await w.webContents.executeJavaScript(`window.__brotoReuniao.${a.tipo}(${arg})`, true).catch((e) => {
          register({ tipo: 'app', texto: tr('notch.log.meetingNoStart', { erro: String(e).slice(0, 120) }) })
        })
        return
      }
    }
    await new Promise((ok) => setTimeout(ok, 250))
  }
  register({ tipo: 'app', texto: tr('notch.log.pageSlow') })
}

const notchMeeting = new MeetingInNotch({
  envia: (m) => notchBridge?.send(m),
  pagina: (a) => void inPage(a),
  abreLink: (url) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url)
  },
  abreJanela: () => openWindow(),
  registra: (text) => console.warn(`[notch] ${text}`),
  ignorados: () => config().appsSemChamada ?? [],
  ignora: (a) => {
    const current = config().appsSemChamada ?? []
    if (!current.includes(a.id)) save({ appsSemChamada: [...current, a.id].slice(-50) })
  },
})
const notchNow = () =>
  enabledNotch({
    plataforma: process.platform,
    temAjudante: hasHelper,
    escolha: config().notch,
    temNotch: hasNotch(),
  })

function notchScreens() {
  const main = screen.getPrimaryDisplay().id
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id,
    nome: (d.label || `Tela ${i + 1}`).slice(0, 80),
    principal: d.id === main,
  }))
}

function sendScreens() {
  for (const m of screenMessages(config(), screenIds(), currentLocale())) notchBridge?.send(m)
}

let windowWorkspace: string | null = null
function followWorkspace(url: string) {
  let ws: string | null = null
  try {
    if (ofOrigin(url)) ws = /^\/w\/([^/]+)/.exec(new URL(url).pathname)?.[1] ?? null
  } catch {
    ws = null
  }
  if (!ws) return
  windowWorkspace = decodeURIComponent(ws)
  assinanteNotch?.changeWorkspace(windowWorkspace)
}

function applyNotch() {
  if (!notchNow()) {
    if (notchBridge && notchBridge.estado !== 'desligada') {
      notchBridge.disable()
      register({ tipo: 'app', texto: tr('notch.log.off') })
    }
    assinanteNotch?.disable()
    return
  }
  notchBridge ??= createNotchBridge(
    notchHelper,
    {
      registra: (text) => console.warn(`[notch] ${text}`),
      aoReuniao: (m) => notchMeeting.output(m),
      aoAgir: (action) =>
        void takesNotchAction(action, {
          decide: async (id, decision, version) =>
            (await assinanteNotch?.servidorAtual?.decide(id, decision, version)) ?? 'erro',
          responde: async (id, option) => (await assinanteNotch?.servidorAtual?.reply(id, option)) ?? 'erro',
          fala: async (n, text) => {
            if (assinanteNotch) await assinanteNotch.speak(n, text)
            else notchBridge?.send({ v: 1, tipo: 'fala', n, estado: 'erro' })
          },
          resultado: (id, r) => notchBridge?.result(id, r),
          recarrega: async () => {
            await assinanteNotch?.reload()
          },
          abre: () => openWindow(),
          esconde: () => changeSettings({ notch: false }),
          registra: (text) => console.warn(`[notch] ${text}`),
        }),
    },
    process.platform,
    () => windowProcess(notchPage, join(appFolder, 'dist', 'preloadNotch.cjs')),
  )
  if (notchBridge && (notchBridge.estado === 'desligada' || notchBridge.estado === 'desistiu')) {
    notchBridge.enable()
    register({ tipo: 'app', texto: tr('notch.log.on') })
  }
  const bridge = notchBridge
  if (!bridge) return
  sendScreens()
  assinanteNotch ??= new AssinanteNotch({
    servidor: () =>
      origin() ? new NotchServer(origin(), (url, init) => session.defaultSession.fetch(url, init)) : null,
    fluxo: (url, init) => session.defaultSession.fetch(url, init),
    envia: (m) => bridge.send(m),
    registra: (text) => console.warn(`[notch] ${text}`),
    aoReuniaoComecando: (event) => notchMeeting.startingEvent(event),
  })
  assinanteNotch.changeWorkspace(windowWorkspace)
  assinanteNotch.enable()
}

powerMonitor.on('resume', () => assinanteNotch?.acordou())
powerMonitor.on('suspend', () => {
  if (notchMeeting.gravandoAgora) void inPage({ tipo: 'terminar' })
})

app.on('second-instance', () => openWindow())
app.on('activate', () => openWindow())
app.on('window-all-closed', () => {})
let exitFromMeeting = false
app.on('before-quit', (e) => {
  if (leaving) return
  if (!exitFromMeeting && notchMeeting.gravandoAgora && janela) {
    e.preventDefault()
    void dialog
      .showMessageBox(janela, {
        type: 'question',
        buttons: [tr('quit.stop'), tr('quit.keep')],
        defaultId: 1,
        cancelId: 1,
        message: tr('quit.ask'),
        detail: tr('quit.detail'),
      })
      .then(async ({ response }) => {
        if (response !== 0) return
        exitFromMeeting = true
        void inPage({ tipo: 'terminar' })
        const until = Date.now() + 15_000
        while (notchMeeting.gravandoAgora && Date.now() < until)
          await new Promise((ok) => setTimeout(ok, 300))
        app.quit()
      })
    return
  }
  leaving = true
  e.preventDefault()
  endConnectors()
  systemSound.target()
  assinanteNotch?.disable()
  notchBridge?.disable()
  toServer().then(() => app.quit())
})

const soundHelper = join(resources, 'broto-som')
const systemSound = new SystemSound({
  liga: () => (mac && existsSync(soundHelper) ? spawn(soundHelper, [], { stdio: 'pipe' }) : null),
  aoEstado: (e) => janela?.webContents.send('broto:som:estado', e),
  aoAudio: (ms, pcm) => janela?.webContents.send('broto:som:audio', ms, pcm),
})
const ofBrotoWindow = (e: Electron.IpcMainInvokeEvent) =>
  !!janela && e.sender === janela.webContents && ofOrigin(e.senderFrame?.url ?? '')
ipcMain.handle('broto:som:comeca', (e) => ofBrotoWindow(e) && systemSound.start())
ipcMain.handle('broto:som:para', (e) => {
  if (ofBrotoWindow(e)) systemSound.target()
})

ipcMain.on('broto:reuniao:estado', (e, state: unknown) => {
  if (!janela || e.sender !== janela.webContents || !ofOrigin(e.senderFrame?.url ?? '')) return
  if (typeof state !== 'object' || state === null) return
  const x = state as Partial<PageState>
  notchMeeting.pageState({
    reuniao: (x.reuniao ?? null) as PageState['reuniao'],
    microfone: x.microfone === true,
    ...(typeof x.pronta === 'string' ? { pronta: x.pronta } : {}),
  })
})

ipcMain.on('broto:marca', (_e, n: unknown) => {
  const total = Number(n) || 0
  if (mac) app.dock?.setBadge(total > 0 ? String(total) : '')
  else app.setBadgeCount(total)
})

async function working(): Promise<boolean> {
  if (config().modo !== 'local' || !running()) return inUsage().length > 0
  try {
    return (await system<{ trabalhando: number }>('state')).trabalhando > 0
  } catch {
    return false
  }
}

app.whenReady().then(async () => {
  setLanguage(app.getLocale())
  const changedScreens = () => {
    sendScreens()
    notify()
  }
  screen.on('display-added', changedScreens)
  screen.on('display-removed', changedScreens)
  atualiza.confereAoAbrir()
  app.setAboutPanelOptions({
    applicationName: NAME,
    applicationVersion: app.getVersion(),
    copyright: 'AGPL-3.0',
    credits: tr('about.credits'),
  })
  session.defaultSession.setPermissionRequestHandler((wc, permission, ok) => {
    ok(ofOrigin(wc.getURL()) && PAGE_PERMISSIONS.includes(permission))
  })
  session.defaultSession.setDisplayMediaRequestHandler(async (request, reply) => {
    if (!ofOrigin(request.frame?.url ?? '') || !request.audioRequested) return reply({})
    try {
      const [tela] = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 0, height: 0 },
      })
      reply(tela ? { video: tela, audio: 'loopback' } : {})
    } catch {
      reply({})
    }
  })
  buildMenu()
  updateTray()
  if (hasHelper)
    questionHasNotch(notchHelper).then((yes) => {
      hasNotchCache = yes
      applyNotch()
    })
  else applyNotch()
  updateTools().then(notify)
  scheduleCopies(() => config().modo === 'local' && running())
  atualiza.agendaAtualizacao(
    async () => !(await working()),
    (version) => {
      notify()
      if (Notification.isSupported())
        new Notification({
          title: tr('update.newTitle'),
          body: tr('update.newBody', { versao: version }),
        }).show()
    },
  )
  setInterval(async () => {
    preventSleep(await working())
    updateTray()
  }, 20_000)

  if (!config().modo) return openStart()
  if (!openHidden()) openWindow()
  try {
    await enable()
  } catch (error) {
    register({ tipo: 'erro', texto: (error as Error).message })
    if (config().modo === 'local') {
      let reason = (error as Error).message
      for (;;) {
        const lastOne = copies()[0]
        const buttons = [
          { id: 'retry', label: tr('boot.retry') },
          ...(lastOne ? [{ id: 'restore', label: tr('boot.restore') }] : []),
          { id: 'log', label: tr('boot.openLog') },
          { id: 'quit', label: tr('menu.quitShort') },
        ]
        const { response } = await dialog.showMessageBox({
          type: 'error',
          message: tr('boot.failed'),
          detail: `${reason}${
            lastOne
              ? '\n\n' +
                tr('boot.lastBackup', { quando: new Date(lastOne.em).toLocaleString(currentLocale()) })
              : ''
          }`,
          buttons: buttons.map((b) => b.label),
          defaultId: 0,
          cancelId: buttons.length - 1,
        })
        const choice = buttons[response]?.id
        if (choice === 'log') {
          await shell.openPath(join(records, 'servidor.log'))
          continue
        }
        if (choice === 'quit' || choice === undefined) {
          leaving = true
          app.quit()
          return
        }
        try {
          if (choice === 'restore' && lastOne) restore(lastOne.caminho)
          await enable()
          return
        } catch (e) {
          register({ tipo: 'erro', texto: (e as Error).message })
          reason = (e as Error).message
        }
      }
    }
    openStart(tr('boot.unreachable', { endereco: config().endereco }))
  }
})
