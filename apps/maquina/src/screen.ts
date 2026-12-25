import { existsSync, mkdirSync, rmSync, symlinkSync } from 'node:fs'
import { connect, type Socket } from 'node:net'
import { join } from 'node:path'
import { type Subprocess, spawn, spawnSync } from 'bun'
import { findBrowser } from './computer'
import { downloadedFolder, prepareDownloads } from './downloaded'
import { proxyArgs, proxyPort } from './egressProxy'
import { enableShared } from './files'
import { destinationsFor, networkFilter } from './networkFilter'
import {
  argsWithoutScreen,
  type Browser,
  inPage,
  keyboardEvents,
  launchBrowser,
  mouseEvents,
  type PageAction,
  type PageMouse,
} from './page'
import { hasCompleteArea, prepareVisual, Session } from './workArea'

const WIDTH = 1280
const HEIGHT = 800

export { workAreaHas as tem } from './workArea'

import type { Guard } from './guard'
import { t } from './i18n'
import { workAreaHas } from './workArea'

export function resources(guard: Guard | null = null, has = workAreaHas) {
  const browser = findBrowser()
  return {
    tela: !guard && has('Xtigervnc') && has('xdotool') && has('import'),
    navegador: browser,
    janelas: ['openbox', 'xfwm4', 'fluxbox'].find(has) ?? null,
    areaCompleta: hasCompleteArea(),
  }
}

interface Desktop {
  display: number
  socket: string
  x: Subprocess
  janelas: Subprocess | null
  sessao: Session | null
  navegador: Browser | null
}

export function pngSize(base64: string): { largura: number; altura: number } | null {
  const b = Buffer.from(base64.slice(0, 64), 'base64')
  if (b.length < 24 || b.toString('ascii', 1, 4) !== 'PNG') return null
  return { largura: b.readUInt32BE(16), altura: b.readUInt32BE(20) }
}

export function xtigervncArgs(display: number, socket: string) {
  return [
    'Xtigervnc',
    `:${display}`,
    '-geometry',
    `${WIDTH}x${HEIGHT}`,
    '-depth',
    '24',
    '-rfbport',
    '-1',
    '-rfbunixpath',
    socket,
    '-rfbunixmode',
    '0600',
    '-SecurityTypes',
    'None',
    '-AlwaysShared',
    '-nolisten',
    'tcp',
    '-desktop',
    'broto',
  ]
}

export class Screens {
  private telas = new Map<string, Desktop>()
  private navegadoresSemTela = new Map<string, Browser>()
  private proximo = 40
  private nomes = new Map<string, string>()
  private pastasComCompartilhadaConferida = new Set<string>()
  constructor(
    private raiz: string,
    private guard: Guard | null = null,
  ) {}

  private profileOf(agent: string) {
    return this.guard?.state('perfis', agent) ?? join(this.pasta(agent), '.navegador')
  }

  private downloadsOf(agent: string) {
    return this.guard?.state('baixados', agent) ?? downloadedFolder(this.pasta(agent))
  }

  pasta(agent: string) {
    const p = join(this.raiz, 'agentes', agent.replace(/[^a-zA-Z0-9_-]/g, ''))
    mkdirSync(p, { recursive: true })
    if (!this.pastasComCompartilhadaConferida.has(p)) {
      enableShared(this.raiz, p)
      if (this.guard)
        try {
          symlinkSync(this.guard.state('baixados', agent), downloadedFolder(p))
        } catch {}
      this.pastasComCompartilhadaConferida.add(p)
    }
    return p
  }

  display(agent: string) {
    return this.telas.get(agent)?.display ?? null
  }

  async ensure(agent: string): Promise<Desktop> {
    const already = this.telas.get(agent)
    if (already && already.x.exitCode === null) return already
    const r = resources(this.guard)
    if (!r.tela) throw new Error(t('screen.none'))
    let display = this.proximo++
    while (existsSync(`/tmp/.X11-unix/X${display}`) || existsSync(`/tmp/.X${display}-lock`))
      display = this.proximo++
    const socket = join(this.raiz, 'telas', `${agent.replace(/[^a-zA-Z0-9_-]/g, '')}.sock`)
    mkdirSync(join(this.raiz, 'telas'), { recursive: true })
    rmSync(socket, { force: true })
    const x = spawn(xtigervncArgs(display, socket), { stdout: 'ignore', stderr: 'ignore' })
    for (let i = 0; i < 50 && !existsSync(socket); i++) await Bun.sleep(100)
    if (!existsSync(socket)) {
      x.kill()
      throw new Error(t('screen.notStarted'))
    }
    const home = this.pasta(agent)
    const env = { ...process.env, DISPLAY: `:${display}`, HOME: home }
    if (workAreaHas('xsetroot')) spawnSync(['xsetroot', '-solid', '#14171c'], { env })
    let session: Session | null = null
    let windows: Subprocess | null = null
    if (r.areaCompleta) {
      prepareVisual({
        home,
        nome: this.nomes.get(agent) ?? 'agente',
        navegador: r.navegador,
        perfil: join(home, '.navegador'),
        largura: WIDTH,
        altura: HEIGHT,
      })
      session = new Session(env)
      await session.enable()
    } else if (r.janelas) windows = spawn([r.janelas], { env, stdout: 'ignore', stderr: 'ignore' })
    const d: Desktop = { display, socket, x, janelas: windows, sessao: session, navegador: null }
    this.telas.set(agent, d)
    return d
  }

  private env(d: Desktop, agent: string) {
    return d.sessao?.env ?? { ...process.env, DISPLAY: `:${d.display}`, HOME: this.pasta(agent) }
  }

  nomeia(agent: string, name: string) {
    this.nomes.set(agent, name)
  }

  enabled(agent: string) {
    const d = this.telas.get(agent)
    return Boolean(d && d.x.exitCode === null) || Boolean(this.navegadoresSemTela.get(agent)?.aberto)
  }

  private browserWithoutOpenScreen(agent: string) {
    const n = this.navegadoresSemTela.get(agent)
    return n?.aberto ? n : null
  }

  private requirePage(agent: string) {
    const n = this.browserWithoutOpenScreen(agent)
    if (n) return n
    throw new Error(t('screen.noDesktop'))
  }

  async miniatura(agent: string, width = 480) {
    const n = this.browserWithoutOpenScreen(agent)
    if (n) {
      const metricas = await n
        .naAba<{ cssLayoutViewport: { clientWidth: number; clientHeight: number } }>('Page.getLayoutMetrics')
        .catch(() => null)
      const v = metricas?.cssLayoutViewport
      if (!v?.clientWidth || !v.clientHeight) return null
      const scale = width / v.clientWidth
      const r = await n
        .naAba<{ data: string }>('Page.captureScreenshot', {
          format: 'jpeg',
          quality: 72,
          clip: { x: 0, y: 0, width: v.clientWidth, height: v.clientHeight, scale: scale },
        })
        .catch(() => null)
      return r ? { jpg: r.data, largura: width, altura: Math.round(v.clientHeight * scale) } : null
    }
    const d = this.telas.get(agent)
    if (!d || d.x.exitCode !== null) return null
    const p = spawnSync(
      [
        'import',
        '-display',
        `:${d.display}`,
        '-window',
        'root',
        '-resize',
        `${width}x`,
        '-quality',
        '72',
        'jpeg:-',
      ],
      { env: this.env(d, agent) },
    )
    if (p.exitCode !== 0) return null
    const height = Math.round((HEIGHT * width) / WIDTH)
    return { jpg: Buffer.from(p.stdout).toString('base64'), largura: width, altura: height }
  }

  async foto(agent: string) {
    if (!resources(this.guard).tela) {
      const r = await this.requirePage(agent).naAba<{ data: string }>('Page.captureScreenshot', {
        format: 'png',
      })
      return { png: r.data, ...(pngSize(r.data) ?? { largura: WIDTH, altura: HEIGHT }) }
    }
    const d = await this.ensure(agent)
    const p = spawnSync(['import', '-display', `:${d.display}`, '-window', 'root', 'png:-'], {
      env: this.env(d, agent),
    })
    if (p.exitCode !== 0) throw new Error(t('screen.failed', { detalhe: p.stderr.toString().slice(0, 200) }))
    return { png: Buffer.from(p.stdout).toString('base64'), largura: WIDTH, altura: HEIGHT }
  }

  private xdo(d: Desktop, agent: string, args: string[]) {
    const p = spawnSync(['xdotool', ...args], { env: this.env(d, agent) })
    if (p.exitCode !== 0)
      throw new Error(p.stderr.toString().slice(0, 200) || t('command.failed', { cmd: 'xdotool' }))
  }

  async mouse(agent: string, o: PageMouse) {
    if (!resources(this.guard).tela) {
      const n = this.requirePage(agent)
      for (const c of mouseEvents(o)) await n.naAba(c.metodo, c.params)
      return { ok: true }
    }
    const d = await this.ensure(agent)
    const go = (x?: number, y?: number) =>
      x !== undefined && y !== undefined
        ? ['mousemove', '--sync', String(Math.round(x)), String(Math.round(y))]
        : []
    const v = go(o.x, o.y)
    if (o.acao === 'mover') this.xdo(d, agent, v)
    else if (o.acao === 'clicar') this.xdo(d, agent, [...v, ...(v.length ? [] : []), 'click', '1'])
    else if (o.acao === 'duplo') this.xdo(d, agent, [...v, 'click', '--repeat', '2', '1'])
    else if (o.acao === 'direito') this.xdo(d, agent, [...v, 'click', '3'])
    else if (o.acao === 'arrastar' && o.ate)
      this.xdo(d, agent, [...v, 'mousedown', '1', ...go(o.ate.x, o.ate.y), 'mouseup', '1'])
    else if (o.acao === 'rolar') {
      const button = { cima: '4', baixo: '5', esquerda: '6', direita: '7' }[o.direcao ?? 'baixo'] ?? '5'
      this.xdo(d, agent, [
        ...v,
        'click',
        '--repeat',
        String(Math.min(30, Math.max(1, o.quantidade ?? 5))),
        button,
      ])
    } else throw new Error(t('mouse.unknown', { acao: o.acao }))
    return { ok: true }
  }

  async teclado(agent: string, o: { texto?: string | undefined; teclas?: string | undefined }) {
    if (!resources(this.guard).tela) {
      const n = this.requirePage(agent)
      const keys = o.teclas ? keyboardEvents(o.teclas) : []
      if (o.texto) await n.naAba('Input.insertText', { text: o.texto })
      for (const c of keys) await n.naAba(c.metodo, c.params)
      return { ok: true }
    }
    const d = await this.ensure(agent)
    if (o.texto) this.xdo(d, agent, ['type', '--delay', '8', '--', o.texto])
    if (o.teclas) this.xdo(d, agent, ['key', '--', ...o.teclas.split(/\s+/).filter(Boolean)])
    return { ok: true }
  }

  async navegador(agent: string, url: string) {
    const r = resources(this.guard)
    if (!r.navegador) throw new Error(t('browser.none'))
    if (!r.tela) return this.browserWithoutScreen(agent, url, r.navegador)
    const d = await this.ensure(agent)
    const profile = this.profileOf(agent)
    const args = [
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-dev-shm-usage',
      '--password-store=basic',
      '--test-type',
      '--disable-background-networking',
      '--disable-component-update',
      ...(d.sessao ? ['--start-maximized'] : ['--window-position=0,0', `--window-size=${WIDTH},${HEIGHT}`]),
      ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),
      url,
    ]
    if (d.navegador?.aberto) {
      try {
        await d.navegador.abre(url)
        return { ok: true }
      } catch {
        d.navegador.kill()
        d.navegador = null
        await Bun.sleep(500)
      }
    }
    spawnSync(['/usr/bin/pkill', '-f', '--', `--user-data-dir=${profile}`])
    prepareDownloads(profile, this.downloadsOf(agent))
    const proxy = proxyArgs(await proxyPort(agent, destinationsFor(agent)))
    d.navegador = launchBrowser(r.navegador, [...proxy, ...args], this.env(d, agent), networkFilter(agent))
    await Bun.sleep(1500)
    return { ok: true }
  }

  private async browserWithoutScreen(agent: string, url: string, bin: string) {
    const open = this.navegadoresSemTela.get(agent)
    if (open?.aberto) {
      try {
        await open.abre(url)
        return { ok: true }
      } catch {
        open.kill()
        this.navegadoresSemTela.delete(agent)
        await Bun.sleep(500)
      }
    }
    const profile = this.profileOf(agent)
    if (process.platform !== 'win32') spawnSync(['/usr/bin/pkill', '-f', '--', `--user-data-dir=${profile}`])
    prepareDownloads(profile, this.downloadsOf(agent))
    const args = argsWithoutScreen(profile, url, WIDTH, HEIGHT, process.getuid?.() === 0)
    const proxy = proxyArgs(await proxyPort(agent, destinationsFor(agent)))
    this.navegadoresSemTela.set(
      agent,
      launchBrowser(bin, [...proxy, ...args], undefined, networkFilter(agent)),
    )
    await Bun.sleep(1500)
    return { ok: true }
  }

  async fechaNavegador(agent: string) {
    const without = this.navegadoresSemTela.get(agent)
    if (without) {
      without.kill()
      this.navegadoresSemTela.delete(agent)
      await Bun.sleep(500)
    }
    const d = this.telas.get(agent)
    if (d?.navegador) {
      d.navegador.kill()
      d.navegador = null
      await Bun.sleep(500)
    }
    return { ok: true }
  }

  async pagina(agent: string, a: PageAction) {
    const nav = this.browserWithoutOpenScreen(agent) ?? this.telas.get(agent)?.navegador
    if (!nav?.aberto) throw new Error(t('browser.notOpen'))
    return inPage(nav, a)
  }

  async abreVnc(agent: string): Promise<Socket> {
    const d = await this.ensure(agent)
    return await new Promise((ok, failure) => {
      const s = connect(d.socket)
      s.once('connect', () => ok(s))
      s.once('error', failure)
    })
  }

  desliga(agent: string) {
    this.navegadoresSemTela.get(agent)?.kill()
    this.navegadoresSemTela.delete(agent)
    const d = this.telas.get(agent)
    if (!d) return
    d.navegador?.kill()
    d.janelas?.kill()
    d.sessao?.disable()
    d.x.kill()
    this.telas.delete(agent)
  }

  abertas() {
    const browserOnly = [...this.navegadoresSemTela.keys()].filter((a) => !this.telas.has(a)).length
    return this.telas.size + browserOnly
  }

  desligaTudo() {
    for (const a of new Set([...this.telas.keys(), ...this.navegadoresSemTela.keys()])) this.desliga(a)
  }
}

const RFB = {
  SetPixelFormat: 0,
  SetEncodings: 2,
  FramebufferUpdateRequest: 3,
  KeyEvent: 4,
  PointerEvent: 5,
  ClientCutText: 6,
  EnableContinuousUpdates: 150,
  ClientFence: 248,
  Xvp: 250,
  SetDesktopSize: 251,
  QemuTeclaEstendida: 255,
}

const VIEW_ONLY_MESSAGES = new Set<number>([
  RFB.SetPixelFormat,
  RFB.SetEncodings,
  RFB.FramebufferUpdateRequest,
  RFB.EnableContinuousUpdates,
  RFB.ClientFence,
])

const RFB_VERSION_BYTES = 12
const SECURITY_TYPE_BYTES = 1
const CLIENT_INIT_BYTES = 1

export function viewOnlyFilter() {
  let start = RFB_VERSION_BYTES + SECURITY_TYPE_BYTES + CLIENT_INIT_BYTES
  let rest = Buffer.alloc(0)
  return (piece: Buffer): Buffer => {
    let buf = Buffer.concat([rest, piece])
    const exit: Buffer[] = []
    if (start > 0) {
      const n = Math.min(start, buf.length)
      exit.push(buf.subarray(0, n))
      buf = buf.subarray(n)
      start -= n
    }
    while (buf.length > 0) {
      const type = buf[0] as number
      let tam = 0
      if (type === RFB.SetPixelFormat) tam = 20
      else if (type === RFB.SetEncodings) {
        if (buf.length < 4) break
        tam = 4 + 4 * buf.readUInt16BE(2)
      } else if (type === RFB.FramebufferUpdateRequest) tam = 10
      else if (type === RFB.KeyEvent) tam = 8
      else if (type === RFB.PointerEvent) tam = 6
      else if (type === RFB.ClientCutText) {
        if (buf.length < 8) break
        tam = 8 + buf.readUInt32BE(4)
      } else if (type === RFB.EnableContinuousUpdates) tam = 10
      else if (type === RFB.ClientFence) {
        if (buf.length < 9) break
        tam = 9 + (buf[8] as number)
      } else if (type === RFB.SetDesktopSize) {
        if (buf.length < 7) break
        tam = 8 + 16 * (buf[6] as number)
      } else if (type === RFB.Xvp) tam = 4
      else if (type === RFB.QemuTeclaEstendida) tam = 12
      else return Buffer.concat(exit)
      if (buf.length < tam) break
      if (VIEW_ONLY_MESSAGES.has(type)) exit.push(buf.subarray(0, tam))
      buf = buf.subarray(tam)
    }
    rest = Buffer.from(buf)
    return Buffer.concat(exit)
  }
}
