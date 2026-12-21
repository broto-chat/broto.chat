import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, hostname } from 'node:os'
import { join } from 'node:path'
import {
  type AjustesApp,
  type AlcanceApp,
  comandoDeInstalar,
  type EstadoComputador,
  INSTALAR_SERVIDOR,
  instrucoesDeInstalar,
  JEITOS_DE_ACESSO,
} from '@broto/tipos'
import { avisoDeVersao } from '@broto/tipos/versoes'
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
import * as atualiza from '../atualizacao/atualiza'
import {
  abreAjustesDoSistema,
  acordado,
  aoMudar,
  atividadeRecente,
  atualizaFerramentas,
  conectorLigado,
  emUso,
  encerraConectores,
  esqueceMaquina,
  ferramentasConhecidas,
  guardaMaquina,
  ligaMaquinasSalvas,
  naoDorme,
  paraTodas,
  pedePermissao,
  permissoes,
  registra,
} from '../computador/computador'
import { cifra, config, horaDasCopias, salva } from '../config/config'
import { lembra, normaliza, servidoresConhecidos } from '../config/servidores'
import {
  criaPonteNotch,
  levaAcaoDoNotch,
  notchLigado,
  type PonteNotch,
  perguntaTemNotch,
} from '../notch/notch'
import { AssinanteNotch } from '../notch/notchEventos'
import { processoDaJanela } from '../notch/notchJanela'
import { ServidorDoNotch } from '../notch/notchServidor'
import { type AcaoNaPagina, type EstadoDaPagina, ReuniaoNoNotch } from '../notch/reuniaoNoNotch'
import { SomDoSistema } from '../notch/somDoSistema'
import { ESCALA_DO_NOTCH, idsDasTelas, mensagensDasTelas } from '../notch/telasDoNotch'
import { pastaPermitida } from '../seguranca/caminhos'
import {
  DOWNLOAD_TAILSCALE,
  desligaTailscale,
  estadoTailscale,
  ligaTailscale,
  servidoresNaRede,
} from '../servidor/alcance'
import { agendaCopias, copiaAgora, copias, pastaDasCopias, restaura } from '../servidor/copias'
import {
  dados,
  defineEnderecoTailscale,
  ehBroto,
  encerraOrfaos,
  endereco,
  enderecoPublico,
  ligaServidor,
  PORTA_PREFERIDA,
  paraServidor,
  recursos,
  registros,
  rodando,
  saudeDoBroto,
  sistema,
} from '../servidor/servidorLocal'
import { ehPaginaDoInicio } from './paginaInicio'

const NOME = 'broto.chat'
const NUVEM = process.env.BROTO_NUVEM ?? 'https://nuvem.broto.chat'
const mac = process.platform === 'darwin'

app.setName(NOME)
if (!app.requestSingleInstanceLock()) app.quit()

const pastaDoApp = app.getAppPath()
let janela: BrowserWindow | null = null
let bandeja: Tray | null = null
let saindo = false
let erroDoInicio = ''

function origem(): string {
  const c = config()
  return c.modo === 'local' ? endereco() : c.endereco.replace(/\/$/, '')
}
const PERMISSOES_DA_PAGINA: string[] = [
  'media',
  'display-capture',
  'notifications',
  'clipboard-sanitized-write',
  'fullscreen',
]

const daOrigem = (url: string) => {
  const o = origem()
  return Boolean(o) && (url === o || url.startsWith(`${o}/`))
}

const fundo = '#0e0e0e'
const comBarra = mac
  ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 16, y: 13 } }
  : { autoHideMenuBar: true }
const icone = () => nativeImage.createFromPath(join(recursos, 'icone.png'))

const paginaDoInicio = () => join(recursos, 'inicio', 'index.html')
const ehInicio = (url: string) => ehPaginaDoInicio(url, paginaDoInicio())
const naInicio = () => Boolean(janela && !janela.isDestroyed() && ehInicio(janela.webContents.getURL()))

function criaJanela(tamanho: { width: number; height: number }) {
  const j = new BrowserWindow({
    ...tamanho,
    title: NOME,
    show: false,
    backgroundColor: fundo,
    icon: icone(),
    ...comBarra,
    webPreferences: {
      preload: join(pastaDoApp, 'dist', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  })
  j.once('ready-to-show', () => j.show())
  j.webContents.setWindowOpenHandler(({ url }) => {
    if (!naInicio() && daOrigem(url)) return { action: 'allow' }
    if (/^https?:|^mailto:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  j.webContents.on('will-navigate', (e, url) => {
    if (naInicio()) return e.preventDefault()
    if (daOrigem(url) || url.startsWith('file:')) return
    if (/^https:/.test(url)) return
    e.preventDefault()
  })
  j.webContents.on('did-navigate', (_e, url) => segueWorkspace(url))
  j.webContents.on('did-navigate-in-page', (_e, url) => segueWorkspace(url))
  j.on('close', (e) => {
    if (saindo || !config().modo) return
    e.preventDefault()
    j.hide()
  })
  j.on('closed', () => {
    janela = null
    if (!saindo && !config().modo) app.quit()
  })
  janela = j
  return j
}

function abreInicio(erro = '') {
  erroDoInicio = erro
  const nova = !janela
  const j = janela ?? criaJanela({ width: 1120, height: 760 })
  j.setMinimumSize(720, 560)
  if (nova) {
    j.loadFile(paginaDoInicio())
    return
  }
  if (naInicio()) j.webContents.reload()
  else j.loadFile(paginaDoInicio())
  if (j.isMinimized()) j.restore()
  j.show()
}

function abreJanela() {
  if (!config().modo) return abreInicio()
  if (janela && !naInicio()) {
    if (janela.isMinimized()) janela.restore()
    janela.show()
    janela.focus()
    return
  }
  const j = janela ?? criaJanela({ width: 1320, height: 860 })
  j.setMinimumSize(760, 520)
  if (origem()) j.loadURL(origem())
  else j.loadFile(join(recursos, 'inicio', 'carregando.html'))
  if (j.isVisible()) j.focus()
}

const carrega = () => {
  if (janela && origem() && !naInicio()) janela.loadURL(origem())
}

async function liga() {
  const c = config()
  if (c.modo === 'local') {
    if (c.alcance.tipo === 'tailscale' || c.alcance.tipo === 'funnel') {
      const t = await estadoTailscale()
      if (t.nome) defineEnderecoTailscale(`https://${t.nome}`)
    }
    await ligaServidor((erro) => {
      registra({ tipo: 'erro', texto: erro })
      dialog.showErrorBox('O broto.chat parou', erro)
    })
    registra({ tipo: 'servidor', texto: `Servidor ligado em ${endereco()}` })
  } else if (c.modo) {
    const versao = await ehBroto(c.endereco, 8000)
    if (!versao) throw new Error(`não alcancei ${c.endereco}`)
    registra({ tipo: 'app', texto: `Conectado a ${c.endereco}` })
    const aviso = avisoDeVersao(app.getVersion(), (await saudeDoBroto(c.endereco, 8000)) ?? {})
    if (aviso) {
      registra({ tipo: 'erro', texto: aviso.texto })
      void dialog.showMessageBox({
        type: 'warning',
        title: aviso.quem === 'app' ? 'O app precisa de atualização' : 'O servidor precisa de atualização',
        message: aviso.texto,
      })
    }
  }
  carrega()
  await ligaMaquinasSalvas()
  atualiza.confirma()
  atualizaBandeja()
}

async function reiniciaServidor() {
  if (config().modo !== 'local') return
  await paraServidor()
  await ligaServidor((erro) => dialog.showErrorBox('O broto.chat parou', erro))
  registra({ tipo: 'servidor', texto: 'Servidor reiniciado' })
  carrega()
}

async function trocaModo() {
  encerraConectores()
  await paraServidor()
  salva({ modo: null })
  abreInicio()
  atualizaBandeja()
}

let trocando = false
async function trocaServidor(alvo: unknown): Promise<{ ok: boolean; erro?: string }> {
  if (typeof alvo !== 'string' || !alvo.trim()) return { ok: false, erro: 'Escolha para onde ir.' }
  if (trocando) return { ok: false, erro: 'Já estou trocando. Espere um pouco.' }
  const c = config()
  const local = alvo === 'local'
  const e = local ? '' : normaliza(alvo.slice(0, 300))
  if (local ? c.modo === 'local' : c.modo === 'servidor' && c.endereco === e) return { ok: true }
  if (!local && !(await ehBroto(e, 8000)))
    return { ok: false, erro: `Não achei um broto.chat em ${e}. Confira o endereço.` }
  trocando = true
  const antes = { modo: c.modo, endereco: c.endereco }
  try {
    encerraConectores()
    if (!local) await paraServidor()
    salva(local ? { modo: 'local' } : { modo: 'servidor', endereco: e, servidores: lembra(c.servidores, e) })
    registra({ tipo: 'app', texto: local ? 'Trocou para este computador' : `Trocou para ${e}` })
    await liga()
    return { ok: true }
  } catch (x) {
    registra({ tipo: 'erro', texto: (x as Error).message })
    encerraConectores()
    if (local) await paraServidor()
    salva(antes)
    await liga().catch(() => {})
    return { ok: false, erro: local ? 'O servidor deste computador não ligou.' : (x as Error).message }
  } finally {
    trocando = false
    atualizaBandeja()
  }
}

function servidoresDoApp() {
  const c = config()
  return {
    atual: c.modo === 'local' ? 'local' : c.modo === 'servidor' ? c.endereco : null,
    lista: servidoresConhecidos(c),
  }
}

function abreAoLigar(): boolean {
  if (process.platform === 'linux')
    return existsSync(join(homedir(), '.config', 'autostart', 'broto.chat.desktop'))
  return app.getLoginItemSettings().openAtLogin
}
function mudaAbreAoLigar(ligado: boolean) {
  if (process.platform === 'linux') {
    const arq = join(homedir(), '.config', 'autostart', 'broto.chat.desktop')
    if (!ligado) return rmSync(arq, { force: true })
    mkdirSync(join(homedir(), '.config', 'autostart'), { recursive: true })
    writeFileSync(
      arq,
      `[Desktop Entry]\nType=Application\nName=broto.chat\nExec="${process.execPath}" --escondido\nX-GNOME-Autostart-enabled=true\n`,
    )
    return
  }
  app.setLoginItemSettings({ openAtLogin: ligado, args: ['--escondido'] })
}
const abertoEscondido = () =>
  app.getLoginItemSettings().wasOpenedAtLogin || process.argv.includes('--escondido')

function atualizaBandeja() {
  if (!bandeja) {
    const img = nativeImage.createFromPath(join(recursos, mac ? 'trayTemplate.png' : 'icone.png'))
    if (mac) img.setTemplateImage(true)
    bandeja = new Tray(mac ? img : img.resize({ width: 16, height: 16 }))
    bandeja.setToolTip(NOME)
    if (!mac) bandeja.on('click', () => abreJanela())
  }
  const c = config()
  const usando = emUso()
  const onde =
    c.modo === 'local'
      ? `Neste computador · ${rodando() ? 'ligado' : 'desligado'}`
      : c.modo
        ? `Em ${c.endereco.replace(/^https?:\/\//, '')}`
        : 'Escolha onde o broto roda'
  bandeja.setContextMenu(
    Menu.buildFromTemplate([
      { label: onde, enabled: false },
      ...(usando.length
        ? [
            {
              label: `${usando.length === 1 ? 'Um agente está' : `${usando.length} agentes estão`} usando este computador`,
              enabled: false,
            },
            {
              label: 'Parar os agentes neste computador',
              click: () => {
                paraTodas()
                atualizaBandeja()
              },
            },
          ]
        : []),
      { type: 'separator' },
      { label: 'Abrir o broto.chat', click: () => abreJanela() },
      { label: 'Este computador…', enabled: Boolean(c.modo), click: () => vai('ajustes/computador') },
      { label: 'Abrir no navegador', enabled: Boolean(origem()), click: () => shell.openExternal(origem()) },
      { type: 'separator' },
      {
        label: mac ? 'Abrir ao ligar o Mac' : 'Abrir ao ligar o computador',
        type: 'checkbox',
        checked: abreAoLigar(),
        click: (item) => {
          mudaAbreAoLigar(item.checked)
          atualizaBandeja()
        },
      },
      ...(c.modo === 'local' || c.modo === 'servidor'
        ? [
            {
              label: 'Ir para',
              submenu: [
                { label: 'Este computador', value: 'local' },
                ...servidoresConhecidos(c).map((e) => ({ label: e.replace(/^https?:\/\//, ''), value: e })),
              ].map((o) => ({
                label: o.label,
                type: 'radio' as const,
                checked: servidoresDoApp().atual === o.value,
                click: () => {
                  void trocaServidor(o.value).then((r) => {
                    if (!r.ok && r.erro) dialog.showErrorBox('Não deu para trocar', r.erro)
                  })
                },
              })),
            },
          ]
        : []),
      { label: 'Trocar onde o broto roda…', click: () => trocaModo() },
      { type: 'separator' },
      { label: 'Sair do broto.chat', accelerator: mac ? 'Command+Q' : 'Ctrl+Q', click: () => app.quit() },
    ]),
  )
}

function vai(rota: string) {
  abreJanela()
  janela?.webContents.executeJavaScript(
    `window.dispatchEvent(new CustomEvent('broto:ir', { detail: ${JSON.stringify(rota)} }))`,
  )
}

function montaMenu() {
  const ajuda = [
    { label: 'Abrir no navegador', click: () => origem() && shell.openExternal(origem()) },
    { label: 'Mostrar a pasta dos dados', click: () => shell.openPath(dados) },
    { label: 'Mostrar o registro do servidor', click: () => shell.openPath(join(registros, 'servidor.log')) },
  ]
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(mac
        ? [
            {
              label: NOME,
              submenu: [
                { role: 'about' as const, label: 'Sobre o broto.chat' },
                { type: 'separator' as const },
                { label: 'Ajustes…', accelerator: 'Command+,', click: () => vai('ajustes') },
                { label: 'Este computador…', click: () => vai('ajustes/computador') },
                { type: 'separator' as const },
                { role: 'hide' as const, label: 'Ocultar o broto.chat' },
                { role: 'hideOthers' as const, label: 'Ocultar os outros' },
                { role: 'unhide' as const, label: 'Mostrar tudo' },
                { type: 'separator' as const },
                { role: 'quit' as const, label: 'Sair do broto.chat' },
              ],
            },
          ]
        : [
            {
              label: 'Arquivo',
              submenu: [
                { label: 'Ajustes…', accelerator: 'Ctrl+,', click: () => vai('ajustes') },
                { label: 'Este computador…', click: () => vai('ajustes/computador') },
                { type: 'separator' as const },
                { role: 'quit' as const, label: 'Sair' },
              ],
            },
          ]),
      {
        label: 'Editar',
        submenu: [
          { role: 'undo', label: 'Desfazer' },
          { role: 'redo', label: 'Refazer' },
          { type: 'separator' },
          { role: 'cut', label: 'Recortar' },
          { role: 'copy', label: 'Copiar' },
          { role: 'paste', label: 'Colar' },
          { role: 'pasteAndMatchStyle', label: 'Colar sem formatação' },
          { role: 'selectAll', label: 'Selecionar tudo' },
        ],
      },
      {
        label: 'Visualizar',
        submenu: [
          { role: 'reload', label: 'Recarregar' },
          { role: 'toggleDevTools', label: 'Ferramentas do desenvolvedor' },
          { type: 'separator' },
          { role: 'resetZoom', label: 'Tamanho real' },
          { role: 'zoomIn', label: 'Aumentar' },
          { role: 'zoomOut', label: 'Diminuir' },
          { type: 'separator' },
          { role: 'togglefullscreen', label: 'Tela cheia' },
        ],
      },
      {
        label: 'Janela',
        submenu: [
          { role: 'minimize', label: 'Minimizar' },
          { role: 'zoom', label: 'Zoom' },
          { role: 'close', label: 'Fechar a janela' },
        ],
      },
      { role: 'help', label: 'Ajuda', submenu: ajuda },
    ]),
  )
}

const progresso = (p: string) => {
  if (naInicio()) janela?.webContents.send('broto:inicio:progresso', p)
}

async function encontrados() {
  const achados: { nome: string; endereco: string; aqui?: boolean }[] = []
  for (const p of [PORTA_PREFERIDA, 3000]) {
    const e = `http://localhost:${p}`
    if (e !== endereco() && (await ehBroto(e, 800)))
      achados.push({ nome: 'Este computador', endereco: e, aqui: true })
  }
  return [...achados, ...(await servidoresNaRede().catch(() => []))]
}

function infoDoBuild(): EstadoComputador['build'] {
  try {
    const b = JSON.parse(readFileSync(join(app.getAppPath(), 'package.json'), 'utf8')).build
    return typeof b?.commit === 'string' && typeof b?.data === 'string'
      ? { commit: b.commit, data: b.data }
      : undefined
  } catch {
    return undefined
  }
}

const pedidoDoInicio = (canal: string, f: (...a: never[]) => unknown) =>
  ipcMain.handle(`broto:inicio:${canal}`, async (e, ...args) => {
    if (!janela || e.sender !== janela.webContents || !ehInicio(e.senderFrame?.url ?? ''))
      throw new Error('pedido de fora das boas-vindas')
    return f(...(args as never[]))
  })

pedidoDoInicio('info', async () => ({
  versao: app.getVersion(),
  nome: hostname().replace(/\.local$/, ''),
  plataforma: process.platform,
  comando: INSTALAR_SERVIDOR,
  jeitos: JEITOS_DE_ACESSO,
  erro: erroDoInicio,
  anterior: config().endereco,
  temDados: existsSync(join(dados, 'broto.db')),
}))

pedidoDoInicio('comando', (jeito: unknown, dominio: unknown) => {
  const j = JEITOS_DE_ACESSO.find((x) => x.id === jeito)?.id ?? 'dominio'
  const d = typeof dominio === 'string' ? dominio.slice(0, 300) : ''
  return { ...comandoDeInstalar(j, d), instrucoes: instrucoesDeInstalar(j, d) }
})

pedidoDoInicio('local', async () => {
  try {
    progresso('pasta')
    salva({ modo: 'local' })
    progresso('servidor')
    await liga()
    progresso('pronto')
    abreJanela()
    return { ok: true }
  } catch (e) {
    salva({ modo: null })
    return { ok: false, erro: (e as Error).message }
  }
})

async function entraEm(modo: 'servidor' | 'nuvem', bruto: string) {
  const e = normaliza(bruto)
  if (!(await ehBroto(e, 8000)))
    return {
      ok: false,
      erro:
        modo === 'nuvem'
          ? 'A nuvem do broto.chat ainda não abriu. Use neste computador ou num servidor seu.'
          : `Não achei um broto.chat em ${e}. Confira o endereço (o mesmo que você abre no navegador).`,
    }
  salva({ modo, endereco: e, ...(modo === 'servidor' ? { servidores: lembra(config().servidores, e) } : {}) })
  await liga().catch(() => {})
  abreJanela()
  return { ok: true }
}

pedidoDoInicio('entra', (endereco: string) => entraEm('servidor', String(endereco)))
pedidoDoInicio('nuvem', () => entraEm('nuvem', NUVEM))
pedidoDoInicio('nuvem-aberta', () => ehBroto(normaliza(NUVEM), 4000).catch(() => false))
pedidoDoInicio('procura', () => encontrados())
pedidoDoInicio('copia', (t: string) => clipboard.writeText(String(t)))
pedidoDoInicio('link', (url: string) => {
  if (/^https:\/\//.test(String(url))) shell.openExternal(String(url))
})

function daPagina(e: IpcMainInvokeEvent) {
  if (!janela || e.sender !== janela.webContents || !daOrigem(e.senderFrame?.url ?? ''))
    throw new Error('pedido de fora do broto.chat')
}
const trata = (canal: string, f: (...a: never[]) => unknown) =>
  ipcMain.handle(`broto:pc:${canal}`, async (e, ...args) => {
    daPagina(e)
    return f(...(args as never[]))
  })
const tenta = async (f: () => Promise<unknown>) => {
  try {
    const r = await f()
    return { ok: true, ...(r && typeof r === 'object' ? r : {}) }
  } catch (e) {
    return { ok: false, erro: (e as Error).message }
  }
}
const avisa = () => janela?.webContents.send('broto:pc:mudou')

trata('entrada-local-bilhete', async () => {
  if (!endereco()) return null
  try {
    const r = await sistema<{ bilhete?: unknown }>('entrada-local', {})
    return typeof r.bilhete === 'string' && r.bilhete ? r.bilhete : null
  } catch {
    return null
  }
})
aoMudar(() => {
  avisa()
  atualizaBandeja()
})

async function estado(): Promise<EstadoComputador> {
  const c = config()
  const ts = await estadoTailscale()
  const perms = permissoes()
  const usando = c.maquinas.some((m) => m.ligada)
  return {
    plataforma: process.platform as EstadoComputador['plataforma'],
    versao: app.getVersion(),
    build: infoDoBuild(),
    nome: hostname().replace(/\.local$/, ''),
    modo: c.modo ?? 'local',
    endereco: origem(),
    servidor:
      c.modo === 'local'
        ? {
            rodando: rodando(),
            porta: Number(endereco().split(':').pop()) || null,
            publico: enderecoPublico(),
            registro: join(registros, 'servidor.log'),
          }
        : null,
    permissoes: perms,
    pendencias: usando
      ? perms.filter((p) => p.estado === 'nao' && !['disco', 'microfone'].includes(p.id)).length
      : 0,
    alcance: c.alcance,
    tailscale: { ...ts, download: DOWNLOAD_TAILSCALE },
    abreAoLigar: abreAoLigar(),
    copias: { ...c.copias, lista: c.modo === 'local' ? copias() : [] },
    atualizacao: { ...c.atualizacao, baixando: atualiza.baixandoAgora() },
    naoDormir: c.naoDormir,
    acordado: acordado(),
    notch: {
      disponivel: temAjudante,
      temNotch: temNotch(),
      ligado: notchAgora(),
      telas: telasDoNotch(),
      escolhidas: c.notchTelas,
      tamanho: c.notchTamanho ?? 'padrao',
      semChamada: c.appsSemChamada ?? [],
    },
    maquinas: c.maquinas
      .filter((m) => m.servidor === origem())
      .map(({ token: _, ...m }) => ({ ...m, conectada: conectorLigado({ ...m, token: '' }) })),
    emUso: emUso(),
    ferramentas: ferramentasConhecidas(),
    pastas: pastasDoApp(c.modo === 'local'),
    atividade: atividadeRecente(),
  }
}

function pastasDoApp(local: boolean) {
  return {
    dados: local ? dados : null,
    registros,
    copias: pastaDasCopias(),
    agentes: join(app.getPath('userData'), 'computador', 'agentes'),
  }
}

trata('estado', estado)
trata('permissao', (id: string) => pedePermissao(String(id)).then(avisa))
trata('ajustes-sistema', (id: string) => abreAjustesDoSistema(String(id)))
function mudaAjustes(a: AjustesApp) {
  const c = config()
  if (typeof a.abreAoLigar === 'boolean') mudaAbreAoLigar(a.abreAoLigar)
  salva({
    ...(typeof a.naoDormir === 'boolean' ? { naoDormir: a.naoDormir } : {}),
    ...(typeof a.notch === 'boolean' && temAjudante ? { notch: a.notch } : {}),
    ...(a.notchTelas !== undefined ? { notchTelas: telasValidas(a.notchTelas) } : {}),
    ...(a.notchTamanho && a.notchTamanho in ESCALA_DO_NOTCH ? { notchTamanho: a.notchTamanho } : {}),
    ...(Array.isArray(a.appsSemChamada)
      ? { appsSemChamada: (c.appsSemChamada ?? []).filter((id) => a.appsSemChamada?.includes(id)) }
      : {}),
    ...(a.copias
      ? {
          copias: {
            ...c.copias,
            ...(typeof a.copias.ligadas === 'boolean' ? { ligadas: a.copias.ligadas } : {}),
            ...horaDasCopias(a.copias.hora),
          },
        }
      : {}),
    ...(a.atualizacao
      ? {
          atualizacao: {
            ...c.atualizacao,
            ...(typeof a.atualizacao.automatica === 'boolean'
              ? { automatica: a.atualizacao.automatica }
              : {}),
            ...(a.atualizacao.desfeitaAvisada === true && c.atualizacao.desfeita
              ? { desfeita: { ...c.atualizacao.desfeita, avisada: true } }
              : {}),
          },
        }
      : {}),
  })
  if (typeof a.notch === 'boolean') aplicaNotch()
  if (a.notchTelas !== undefined || a.notchTamanho) mandaTelas()
  avisa()
  atualizaBandeja()
}
trata('muda', mudaAjustes)
trata('alcance', (a: AlcanceApp) =>
  tenta(async () => {
    if (config().modo !== 'local') throw new Error('só vale para o servidor deste computador')
    const antes = config().alcance
    if (a.tipo === 'tailscale' || a.tipo === 'funnel') {
      const porta = Number(endereco().split(':').pop())
      if (antes.tipo === 'tailscale' || antes.tipo === 'funnel') await desligaTailscale()
      const e = await ligaTailscale(porta, a.tipo === 'funnel')
      defineEnderecoTailscale(e)
      salva({ alcance: { tipo: a.tipo } })
      registra({
        tipo: 'servidor',
        texto:
          a.tipo === 'funnel' ? `Aberto na internet em ${e}` : `Alcançável pela rede do Tailscale em ${e}`,
      })
    } else if (a.tipo === 'endereco') {
      const e = normaliza(a.endereco)
      if (!e.startsWith('https://')) throw new Error('use um endereço com https')
      salva({ alcance: { tipo: 'endereco', endereco: e } })
      registra({ tipo: 'servidor', texto: `Alcançável em ${e}` })
    } else {
      salva({ alcance: { tipo: 'local' } })
      registra({ tipo: 'servidor', texto: 'Só neste computador' })
    }
    const tsAntes = antes.tipo === 'tailscale' || antes.tipo === 'funnel'
    if (tsAntes && a.tipo !== 'tailscale' && a.tipo !== 'funnel') await desligaTailscale()
    await reiniciaServidor()
    avisa()
    return { endereco: enderecoPublico() }
  }),
)
trata('copia', () => tenta(() => copiaAgora('pedido').then(avisa)))
trata('restaura', (caminho: string) =>
  tenta(async () => {
    if (!copias().some((x) => x.caminho === caminho)) throw new Error('essa cópia não é desta pasta')
    const ocupados = await trabalhando().catch(() => false)
    const { response } = await dialog.showMessageBox(janela as BrowserWindow, {
      type: 'warning',
      buttons: ['Restaurar', 'Cancelar'],
      defaultId: 1,
      cancelId: 1,
      message: 'Restaurar esta cópia?',
      detail: `O broto.chat volta ao que era nessa hora. O de agora vira uma cópia, para dar para voltar.${
        ocupados
          ? '\n\nHá agentes trabalhando agora: eles param no meio e o que faziam fica como estava na cópia.'
          : ''
      }`,
    })
    if (response !== 0) throw new Error('cancelado')
    encerraConectores()
    await paraServidor()
    restaura(caminho)
    await ligaServidor((erro) => dialog.showErrorBox('O broto.chat parou', erro))
    await ligaMaquinasSalvas()
    carrega()
  }),
)
trata('outra-pasta', async () => {
  const r = await dialog.showOpenDialog(janela as BrowserWindow, {
    title: 'Onde guardar uma cópia também',
    properties: ['openDirectory', 'createDirectory'],
  })
  if (!r.canceled && r.filePaths[0]) salva({ copias: { ...config().copias, outraPasta: r.filePaths[0] } })
  avisa()
})
trata('procura-atualizacao', async () => {
  try {
    const l = await atualiza.procura({ manual: true })
    avisa()
    return { versao: l?.versao ?? null }
  } catch (e) {
    return { versao: null, erro: (e as Error).message }
  }
})
trata('atualiza', () =>
  tenta(async () => {
    const l = await atualiza.procura({ manual: true })
    if (!l) throw new Error('já está na versão mais nova')
    await atualiza.instala(l, avisa)
  }),
)
trata('tenta-de-novo', (versao: string) =>
  tenta(async () => {
    const v = String(versao).replace(/^v/, '')
    if (!config().atualizacao.recusadas.includes(v)) throw new Error('essa versão não foi desfeita')
    atualiza.tentaDeNovo(v)
    const l = await atualiza.procura({ manual: true })
    avisa()
    if (!l) throw new Error('já está na versão mais nova')
    await atualiza.instala(l, avisa)
  }),
)
trata('reinicia', reiniciaServidor)
trata(
  'liga-maquina',
  (m: { workspaceId: string; workspaceNome: string; maquinaId: string; token?: string; ligada: boolean }) =>
    tenta(async () => {
      const servidor = origem()
      const ja = config().maquinas.find((x) => x.servidor === servidor && x.workspaceId === m.workspaceId)
      const token = m.token ? cifra(String(m.token)) : ja?.token
      if (!token) throw new Error('falta o token da máquina')
      await guardaMaquina({
        servidor,
        workspaceId: String(m.workspaceId),
        workspaceNome: String(m.workspaceNome).slice(0, 80),
        maquinaId: String(m.maquinaId),
        token,
        ligada: Boolean(m.ligada),
      })
      avisa()
    }),
)
trata('esquece-maquina', (workspaceId: string) => {
  esqueceMaquina(origem(), String(workspaceId))
  avisa()
})
trata('para-todas', () => {
  paraTodas()
  avisa()
})
trata('troca-modo', trocaModo)
trata('servidores', servidoresDoApp)
trata('troca-servidor', (alvo: unknown) => trocaServidor(alvo))
trata('abre', (caminho: unknown) => {
  const permitidas = Object.values(pastasDoApp(config().modo === 'local')).filter((p): p is string =>
    Boolean(p),
  )
  const pasta = pastaPermitida(caminho, permitidas)
  if (pasta) return shell.openPath(pasta)
  console.warn('[abre] caminho recusado: fora das pastas do app')
})

const ajudanteNotch = join(recursos, 'broto-notch')
const paginaNotch = join(recursos, 'notch-web')
const temAjudante = mac
  ? existsSync(ajudanteNotch)
  : process.platform === 'win32' && existsSync(join(paginaNotch, 'notch.html'))
let temNotchCache = false
const temNotch = () => temNotchCache
let ponteNotch: PonteNotch | null = null
let assinanteNotch: AssinanteNotch | null = null

async function naPagina(a: AcaoNaPagina) {
  if (!janela || janela.isDestroyed()) abreJanela()
  for (let i = 0; i < 60; i++) {
    const w = janela
    if (w && !w.isDestroyed() && !w.webContents.isLoading()) {
      const pronta = await w.webContents
        .executeJavaScript('Boolean(window.__brotoReuniao)')
        .catch(() => false)
      if (pronta) {
        const arg = a.tipo === 'gravar' ? JSON.stringify({ eventoId: a.eventoId, titulo: a.titulo }) : ''
        await w.webContents.executeJavaScript(`window.__brotoReuniao.${a.tipo}(${arg})`, true).catch((e) => {
          registra({ tipo: 'app', texto: `Reunião pelo notch não começou: ${String(e).slice(0, 120)}` })
        })
        return
      }
    }
    await new Promise((ok) => setTimeout(ok, 250))
  }
  registra({ tipo: 'app', texto: 'Reunião pelo notch: a página do broto não abriu a tempo' })
}

const reuniaoNotch = new ReuniaoNoNotch({
  envia: (m) => ponteNotch?.envia(m),
  pagina: (a) => void naPagina(a),
  abreLink: (url) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url)
  },
  abreJanela: () => abreJanela(),
  registra: (texto) => console.warn(`[notch] ${texto}`),
  ignorados: () => config().appsSemChamada ?? [],
  ignora: (a) => {
    const atuais = config().appsSemChamada ?? []
    if (!atuais.includes(a.id)) salva({ appsSemChamada: [...atuais, a.id].slice(-50) })
  },
})
const notchAgora = () =>
  notchLigado({ plataforma: process.platform, temAjudante, escolha: config().notch, temNotch: temNotch() })

function telasDoNotch() {
  const principal = screen.getPrimaryDisplay().id
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id,
    nome: (d.label || `Tela ${i + 1}`).slice(0, 80),
    principal: d.id === principal,
  }))
}

function telasValidas(v: unknown): number[] | null {
  if (!Array.isArray(v)) return null
  const ids = [...new Set(v.filter((x): x is number => Number.isInteger(x) && x >= 0 && x <= 0xffffffff))]
  return ids.length ? ids.slice(0, 16) : null
}

function mandaTelas() {
  for (const m of mensagensDasTelas(config(), idsDasTelas())) ponteNotch?.envia(m)
}

let workspaceDaJanela: string | null = null
function segueWorkspace(url: string) {
  let ws: string | null = null
  try {
    if (daOrigem(url)) ws = /^\/w\/([^/]+)/.exec(new URL(url).pathname)?.[1] ?? null
  } catch {
    ws = null
  }
  if (!ws) return
  workspaceDaJanela = decodeURIComponent(ws)
  assinanteNotch?.mudaWorkspace(workspaceDaJanela)
}

function aplicaNotch() {
  if (!notchAgora()) {
    if (ponteNotch && ponteNotch.estado !== 'desligada') {
      ponteNotch.desliga()
      registra({ tipo: 'app', texto: 'Broto no notch desligado' })
    }
    assinanteNotch?.desliga()
    return
  }
  ponteNotch ??= criaPonteNotch(
    ajudanteNotch,
    {
      registra: (texto) => console.warn(`[notch] ${texto}`),
      aoReuniao: (m) => reuniaoNotch.saida(m),
      aoAgir: (acao) =>
        void levaAcaoDoNotch(acao, {
          decide: async (id, decisao, versao) =>
            (await assinanteNotch?.servidorAtual?.decide(id, decisao, versao)) ?? 'erro',
          responde: async (id, opcao) => (await assinanteNotch?.servidorAtual?.responde(id, opcao)) ?? 'erro',
          fala: async (n, texto) => {
            if (assinanteNotch) await assinanteNotch.falar(n, texto)
            else ponteNotch?.envia({ v: 1, tipo: 'fala', n, estado: 'erro' })
          },
          resultado: (id, r) => ponteNotch?.resultado(id, r),
          recarrega: async () => {
            await assinanteNotch?.recarrega()
          },
          abre: () => abreJanela(),
          esconde: () => mudaAjustes({ notch: false }),
          registra: (texto) => console.warn(`[notch] ${texto}`),
        }),
    },
    process.platform,
    () => processoDaJanela(paginaNotch, join(pastaDoApp, 'dist', 'preloadNotch.cjs')),
  )
  if (ponteNotch && (ponteNotch.estado === 'desligada' || ponteNotch.estado === 'desistiu')) {
    ponteNotch.liga()
    registra({ tipo: 'app', texto: 'Broto no notch ligado' })
  }
  const ponte = ponteNotch
  if (!ponte) return
  mandaTelas()
  assinanteNotch ??= new AssinanteNotch({
    servidor: () =>
      origem() ? new ServidorDoNotch(origem(), (url, init) => session.defaultSession.fetch(url, init)) : null,
    fluxo: (url, init) => session.defaultSession.fetch(url, init),
    envia: (m) => ponte.envia(m),
    registra: (texto) => console.warn(`[notch] ${texto}`),
    aoReuniaoComecando: (evento) => reuniaoNotch.eventoComecando(evento),
  })
  assinanteNotch.mudaWorkspace(workspaceDaJanela)
  assinanteNotch.liga()
}

powerMonitor.on('resume', () => assinanteNotch?.acordou())
powerMonitor.on('suspend', () => {
  if (reuniaoNotch.gravandoAgora) void naPagina({ tipo: 'terminar' })
})

app.on('second-instance', () => abreJanela())
app.on('activate', () => abreJanela())
app.on('window-all-closed', () => {})
let saiDaReuniao = false
app.on('before-quit', (e) => {
  if (saindo) return
  if (!saiDaReuniao && reuniaoNotch.gravandoAgora && janela) {
    e.preventDefault()
    void dialog
      .showMessageBox(janela, {
        type: 'question',
        buttons: ['Parar e sair', 'Continuar gravando'],
        defaultId: 1,
        cancelId: 1,
        message: 'Parar a gravação e sair?',
        detail: 'O que foi gravado fica salvo e vira notas.',
      })
      .then(async ({ response }) => {
        if (response !== 0) return
        saiDaReuniao = true
        void naPagina({ tipo: 'terminar' })
        const ate = Date.now() + 15_000
        while (reuniaoNotch.gravandoAgora && Date.now() < ate) await new Promise((ok) => setTimeout(ok, 300))
        app.quit()
      })
    return
  }
  saindo = true
  e.preventDefault()
  encerraConectores()
  somDoSistema.para()
  assinanteNotch?.desliga()
  ponteNotch?.desliga()
  paraServidor().then(() => app.quit())
})

const ajudanteSom = join(recursos, 'broto-som')
const somDoSistema = new SomDoSistema({
  liga: () => (mac && existsSync(ajudanteSom) ? spawn(ajudanteSom, [], { stdio: 'pipe' }) : null),
  aoEstado: (e) => janela?.webContents.send('broto:som:estado', e),
  aoAudio: (ms, pcm) => janela?.webContents.send('broto:som:audio', ms, pcm),
})
const daJanelaDoBroto = (e: Electron.IpcMainInvokeEvent) =>
  !!janela && e.sender === janela.webContents && daOrigem(e.senderFrame?.url ?? '')
ipcMain.handle('broto:som:comeca', (e) => daJanelaDoBroto(e) && somDoSistema.comeca())
ipcMain.handle('broto:som:para', (e) => {
  if (daJanelaDoBroto(e)) somDoSistema.para()
})

ipcMain.on('broto:reuniao:estado', (e, estado: unknown) => {
  if (!janela || e.sender !== janela.webContents || !daOrigem(e.senderFrame?.url ?? '')) return
  if (typeof estado !== 'object' || estado === null) return
  const x = estado as Partial<EstadoDaPagina>
  reuniaoNotch.estadoDaPagina({
    reuniao: (x.reuniao ?? null) as EstadoDaPagina['reuniao'],
    microfone: x.microfone === true,
    ...(typeof x.pronta === 'string' ? { pronta: x.pronta } : {}),
  })
})

ipcMain.on('broto:marca', (_e, n: unknown) => {
  const total = Number(n) || 0
  if (mac) app.dock?.setBadge(total > 0 ? String(total) : '')
  else app.setBadgeCount(total)
})

async function trabalhando(): Promise<boolean> {
  if (config().modo !== 'local' || !rodando()) return emUso().length > 0
  try {
    return (await sistema<{ trabalhando: number }>('estado')).trabalhando > 0
  } catch {
    return false
  }
}

app.whenReady().then(async () => {
  const telasMudaram = () => {
    mandaTelas()
    avisa()
  }
  screen.on('display-added', telasMudaram)
  screen.on('display-removed', telasMudaram)
  atualiza.confereAoAbrir()
  const encerrados = await encerraOrfaos()
  if (encerrados)
    registra({ tipo: 'app', texto: `Encerrei ${encerrados} processos que ficaram de uma abertura anterior` })
  app.setAboutPanelOptions({
    applicationName: NOME,
    applicationVersion: app.getVersion(),
    copyright: 'AGPL-3.0',
    credits: 'Agentes de IA de qualquer provedor, trabalhando com o seu time.',
  })
  session.defaultSession.setPermissionRequestHandler((wc, permissao, ok) => {
    ok(daOrigem(wc.getURL()) && PERMISSOES_DA_PAGINA.includes(permissao))
  })
  session.defaultSession.setDisplayMediaRequestHandler(async (pedido, responde) => {
    if (!daOrigem(pedido.frame?.url ?? '') || !pedido.audioRequested) return responde({})
    try {
      const [tela] = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 0, height: 0 },
      })
      responde(tela ? { video: tela, audio: 'loopback' } : {})
    } catch {
      responde({})
    }
  })
  montaMenu()
  atualizaBandeja()
  if (temAjudante)
    perguntaTemNotch(ajudanteNotch).then((sim) => {
      temNotchCache = sim
      aplicaNotch()
    })
  else aplicaNotch()
  atualizaFerramentas().then(avisa)
  agendaCopias(() => config().modo === 'local' && rodando())
  atualiza.agendaAtualizacao(
    async () => !(await trabalhando()),
    (versao) => {
      avisa()
      if (Notification.isSupported())
        new Notification({
          title: 'Versão nova do broto.chat',
          body: `A ${versao} está pronta. Atualize pelo aviso no app ou deixe para a madrugada.`,
        }).show()
    },
  )
  setInterval(async () => {
    naoDorme(await trabalhando())
    atualizaBandeja()
  }, 20_000)

  if (!config().modo) return abreInicio()
  if (!abertoEscondido()) abreJanela()
  try {
    await liga()
  } catch (erro) {
    registra({ tipo: 'erro', texto: (erro as Error).message })
    if (config().modo === 'local') {
      let motivo = (erro as Error).message
      for (;;) {
        const ultima = copias()[0]
        const botoes = [
          'Tentar de novo',
          ...(ultima ? ['Restaurar a última cópia'] : []),
          'Abrir o registro',
          'Sair',
        ]
        const { response } = await dialog.showMessageBox({
          type: 'error',
          message: 'O broto.chat não ligou',
          detail: `${motivo}${
            ultima
              ? `\n\nA última cópia é de ${new Date(ultima.em).toLocaleString('pt-BR')}. Restaurar volta os dados àquela hora; o de agora vira uma cópia.`
              : ''
          }`,
          buttons: botoes,
          defaultId: 0,
          cancelId: botoes.length - 1,
        })
        const escolha = botoes[response]
        if (escolha === 'Abrir o registro') {
          await shell.openPath(join(registros, 'servidor.log'))
          continue
        }
        if (escolha === 'Sair' || escolha === undefined) {
          saindo = true
          app.quit()
          return
        }
        try {
          if (escolha === 'Restaurar a última cópia' && ultima) restaura(ultima.caminho)
          await liga()
          return
        } catch (e) {
          registra({ tipo: 'erro', texto: (e as Error).message })
          motivo = (e as Error).message
        }
      }
    }
    abreInicio(`Não alcancei ${config().endereco}. Ele pode estar desligado, ou a rede mudou.`)
  }
})
