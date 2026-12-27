import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import type { Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'bun'
import { BrowserUse } from './browserUse'
import { proxyArgs, proxyPort } from './egressProxy'
import type { Guard } from './guard'
import { t } from './i18n'
import { isAccessibilityRefusal, MissingPermission } from './missingPermission'
import { destinationsFor, networkFilter } from './networkFilter'
import { type Browser, inPage, launchBrowser, type PageAction } from './page'

type Mouse = {
  acao: string
  x?: number | undefined
  y?: number | undefined
  ate?: { x: number; y: number } | undefined
  direcao?: string | undefined
  quantidade?: number | undefined
}

const only = process.platform

export const computerHas = (prog: string) =>
  only === 'win32'
    ? spawnSync(['where', prog]).exitCode === 0
    : spawnSync(['/bin/sh', '-c', `command -v ${prog}`]).exitCode === 0

export function computerResources() {
  const browser = findBrowser()
  if (only === 'darwin') return { tela: true, navegador: browser, janelas: 'macOS' }
  if (only === 'win32') return { tela: true, navegador: browser, janelas: 'Windows' }
  const x11 = Boolean(process.env.DISPLAY) && process.env.XDG_SESSION_TYPE !== 'wayland'
  return {
    tela: x11 && computerHas('xdotool') && computerHas('import'),
    navegador: browser,
    janelas: x11 ? 'X11' : null,
  }
}

export function findBrowser(): string | null {
  const options =
    only === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        ]
      : only === 'win32'
        ? [
            `${process.env.PROGRAMFILES}\\Google\\Chrome\\Application\\chrome.exe`,
            `${process.env['PROGRAMFILES(X86)']}\\Google\\Chrome\\Application\\chrome.exe`,
            `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
            `${process.env['PROGRAMFILES(X86)']}\\Microsoft\\Edge\\Application\\msedge.exe`,
          ]
        : []
  const finding = options.find((c) => c && existsSync(c))
  if (finding) return finding
  if (only === 'linux')
    return ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].find(computerHas) ?? null
  return null
}

const exec = (cmd: string[], input?: string) => {
  const p = spawnSync(cmd, { ...(input !== undefined ? { stdin: Buffer.from(input) } : {}) })
  if (p.exitCode !== 0)
    throw new Error(p.stderr.toString().trim().slice(0, 300) || t('command.failed', { cmd: String(cmd[0]) }))
  return p.stdout.toString()
}

const jxa = (script: string) => exec(['/usr/bin/osascript', '-l', 'JavaScript', '-e', script])

const MAC_KEY: Record<string, number> = {
  return: 36,
  enter: 36,
  tab: 48,
  space: 49,
  backspace: 51,
  delete: 117,
  escape: 53,
  esc: 53,
  left: 123,
  right: 124,
  down: 125,
  up: 126,
  home: 115,
  end: 119,
  page_up: 116,
  prior: 116,
  page_down: 121,
  next: 121,
  f1: 122,
  f2: 120,
  f3: 99,
  f4: 118,
  f5: 96,
  f6: 97,
  f7: 98,
  f8: 100,
  f9: 101,
  f10: 109,
  f11: 103,
  f12: 111,
  a: 0,
  s: 1,
  d: 2,
  f: 3,
  h: 4,
  g: 5,
  z: 6,
  x: 7,
  c: 8,
  v: 9,
  b: 11,
  q: 12,
  w: 13,
  e: 14,
  r: 15,
  y: 16,
  t: 17,
  1: 18,
  2: 19,
  3: 20,
  4: 21,
  6: 22,
  5: 23,
  9: 25,
  7: 26,
  8: 28,
  0: 29,
  o: 31,
  u: 32,
  i: 34,
  p: 35,
  l: 37,
  j: 38,
  k: 40,
  n: 45,
  m: 46,
  minus: 27,
  equal: 24,
  comma: 43,
  period: 47,
  slash: 44,
}
const MOD_MAC: Record<string, number> = {
  cmd: 0x100000,
  super: 0x100000,
  command: 0x100000,
  meta: 0x100000,
  shift: 0x20000,
  ctrl: 0x40000,
  control: 0x40000,
  alt: 0x80000,
  option: 0x80000,
}

const mac = {
  tamanho(): { largura: number; altura: number } {
    const [l, a] = jxa(
      "ObjC.import('AppKit'); var f = $.NSScreen.mainScreen.frame; Math.round(f.size.width) + 'x' + Math.round(f.size.height)",
    )
      .trim()
      .split('x')
      .map(Number)
    return { largura: l || 1440, altura: a || 900 }
  },
  foto() {
    const file = join(tmpdir(), `broto-tela-${process.pid}.png`)
    rmSync(file, { force: true })
    exec(['/usr/sbin/screencapture', '-x', '-C', '-t', 'png', file])
    if (!existsSync(file)) throw new MissingPermission('tela')
    const tam = mac.tamanho()
    spawnSync(['/usr/bin/sips', '-z', String(tam.altura), String(tam.largura), file])
    const png = readFileSync(file).toString('base64')
    rmSync(file, { force: true })
    return { png, ...tam }
  },
  eventos(lines: string[]) {
    try {
      jxa(`ObjC.import('CoreGraphics'); ObjC.import('stdlib');
        function m(t, x, y, b, n) { var e = $.CGEventCreateMouseEvent(null, t, $.CGPointMake(x, y), b);
          if (n) $.CGEventSetIntegerValueField(e, 1, n); $.CGEventPost(0, e); $.usleep(20000) }
        function k(c, f, baixo) { var e = $.CGEventCreateKeyboardEvent(null, c, baixo);
          if (f) $.CGEventSetFlags(e, f); $.CGEventPost(0, e); $.usleep(8000) }
        ${lines.join(';\n')}`)
    } catch (e) {
      throw isAccessibilityRefusal((e as Error).message)
        ? new MissingPermission('acessibilidade')
        : new Error((e as Error).message)
    }
  },
  mouse(o: Mouse) {
    const p = (x?: number, y?: number) => `${Math.round(x ?? 0)}, ${Math.round(y ?? 0)}`
    const where = o.x !== undefined && o.y !== undefined ? p(o.x, o.y) : null
    const here = where ?? 'pos().x, pos().y'
    const pos = 'function pos() { var e = $.CGEventCreate(null); return $.CGEventGetLocation(e) }'
    const l: string[] = [pos]
    if (o.acao === 'mover') l.push(`m(5, ${here}, 0)`)
    else if (o.acao === 'clicar') l.push(`m(5, ${here}, 0)`, `m(1, ${here}, 0, 1)`, `m(2, ${here}, 0, 1)`)
    else if (o.acao === 'duplo')
      l.push(`m(1, ${here}, 0, 1)`, `m(2, ${here}, 0, 1)`, `m(1, ${here}, 0, 2)`, `m(2, ${here}, 0, 2)`)
    else if (o.acao === 'direito') l.push(`m(3, ${here}, 1, 1)`, `m(4, ${here}, 1, 1)`)
    else if (o.acao === 'arrastar' && o.ate)
      l.push(`m(1, ${here}, 0, 1)`, `m(6, ${p(o.ate.x, o.ate.y)}, 0)`, `m(2, ${p(o.ate.x, o.ate.y)}, 0, 1)`)
    else if (o.acao === 'rolar') {
      const c = { cima: 126, baixo: 125, esquerda: 123, direita: 124 }[o.direcao ?? 'baixo'] ?? 125
      if (where) l.push(`m(5, ${here}, 0)`)
      for (let i = 0; i < Math.min(30, Math.max(1, o.quantidade ?? 5)); i++)
        l.push(`k(${c}, 0, true)`, `k(${c}, 0, false)`)
    } else throw new Error(t('mouse.unknown', { acao: o.acao }))
    mac.eventos(l)
  },
  teclas(combos: string[]) {
    const l: string[] = []
    for (const combo of combos) {
      const parts = combo.toLowerCase().split('+')
      const key = parts.pop() as string
      const flags = parts.reduce((f, m) => f | (MOD_MAC[m] ?? 0), 0)
      const code = MAC_KEY[key]
      if (code === undefined) throw new Error(t('key.unknownMac', { tecla: key }))
      l.push(`k(${code}, ${flags}, true)`, `k(${code}, ${flags}, false)`)
    }
    mac.eventos(l)
  },
  texto(t: string) {
    const before = spawnSync(['/usr/bin/pbpaste']).stdout.toString()
    exec(['/usr/bin/pbcopy'], t)
    mac.teclas(['cmd+v'])
    Bun.sleepSync(150)
    exec(['/usr/bin/pbcopy'], before)
  },
}

const ps = (script: string) =>
  exec(['powershell', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script])

const USER32 = `Add-Type -Namespace B -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(int f, int x, int y, int d, int e);'; [B.U]::SetProcessDPIAware() | Out-Null;`

const WIN_KEY: Record<string, string> = {
  return: '{ENTER}',
  enter: '{ENTER}',
  tab: '{TAB}',
  space: ' ',
  backspace: '{BACKSPACE}',
  delete: '{DELETE}',
  escape: '{ESC}',
  esc: '{ESC}',
  left: '{LEFT}',
  right: '{RIGHT}',
  up: '{UP}',
  down: '{DOWN}',
  home: '{HOME}',
  end: '{END}',
  page_up: '{PGUP}',
  page_down: '{PGDN}',
  f1: '{F1}',
  f2: '{F2}',
  f3: '{F3}',
  f4: '{F4}',
  f5: '{F5}',
  f6: '{F6}',
  f7: '{F7}',
  f8: '{F8}',
  f9: '{F9}',
  f10: '{F10}',
  f11: '{F11}',
  f12: '{F12}',
}
const MOD_WIN: Record<string, string> = { ctrl: '^', control: '^', shift: '+', alt: '%' }
const escapeSendKeys = (t: string) => t.replace(/[+^%~(){}[\]]/g, (c) => `{${c}}`)
const psQuotes = (t: string) => `'${t.replaceAll("'", "''")}'`

const win = {
  foto() {
    const output = ps(`${USER32} Add-Type -AssemblyName System.Windows.Forms,System.Drawing;
      $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height;
      $g = [System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size);
      $m = New-Object System.IO.MemoryStream; $i.Save($m, [System.Drawing.Imaging.ImageFormat]::Png);
      "$($b.Width)x$($b.Height)"; [Convert]::ToBase64String($m.ToArray())`)
    const [tam, png] = output.trim().split(/\r?\n/)
    const [width, height] = (tam ?? '').split('x').map(Number)
    return { png: png ?? '', largura: width ?? 0, altura: height ?? 0 }
  },
  mouse(o: Mouse) {
    const go =
      o.x !== undefined && o.y !== undefined
        ? `[B.U]::SetCursorPos(${Math.round(o.x)}, ${Math.round(o.y)}) | Out-Null;`
        : ''
    const ev = (f: number, d = 0) => `[B.U]::mouse_event(${f}, 0, 0, ${d}, 0);`
    let s = go
    if (o.acao === 'mover') s += ''
    else if (o.acao === 'clicar') s += ev(2) + ev(4)
    else if (o.acao === 'duplo') s += ev(2) + ev(4) + ev(2) + ev(4)
    else if (o.acao === 'direito') s += ev(8) + ev(0x10)
    else if (o.acao === 'arrastar' && o.ate)
      s += `${ev(2)} Start-Sleep -Milliseconds 80; [B.U]::SetCursorPos(${Math.round(o.ate.x)}, ${Math.round(o.ate.y)}) | Out-Null; Start-Sleep -Milliseconds 80; ${ev(4)}`
    else if (o.acao === 'rolar') {
      const n = Math.min(30, Math.max(1, o.quantidade ?? 5))
      const side = o.direcao === 'esquerda' || o.direcao === 'direita'
      const signal = o.direcao === 'cima' || o.direcao === 'direita' ? 1 : -1
      s += ev(side ? 0x1000 : 0x800, signal * 120 * n)
    } else throw new Error(t('mouse.unknown', { acao: o.acao }))
    ps(`${USER32} ${s}`)
  },
  teclas(combos: string[]) {
    const code = combos
      .map((combo) => {
        const parts = combo.toLowerCase().split('+')
        const key = parts.pop() as string
        if (parts.some((m) => m === 'super' || m === 'cmd' || m === 'win'))
          throw new Error(t('key.windowsUnsupported'))
        return parts.map((m) => MOD_WIN[m] ?? '').join('') + (WIN_KEY[key] ?? escapeSendKeys(key))
      })
      .join('')
    ps(
      `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait(${psQuotes(code)})`,
    )
  },
  texto(t: string) {
    ps(
      `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait(${psQuotes(escapeSendKeys(t))})`,
    )
  },
}

const xdo = (args: string[]) => exec(['xdotool', ...args])
const linux = {
  foto() {
    const p = spawnSync(['import', '-window', 'root', 'png:-'])
    if (p.exitCode !== 0) throw new Error(t('screen.failed', { detalhe: p.stderr.toString().slice(0, 200) }))
    const [width, height] = exec(['xdotool', 'getdisplaygeometry']).trim().split(/\s+/).map(Number)
    return { png: Buffer.from(p.stdout).toString('base64'), largura: width ?? 0, altura: height ?? 0 }
  },
  mouse(o: Mouse) {
    const go = (x?: number, y?: number) =>
      x !== undefined && y !== undefined
        ? ['mousemove', '--sync', String(Math.round(x)), String(Math.round(y))]
        : []
    const v = go(o.x, o.y)
    if (o.acao === 'mover') xdo(v)
    else if (o.acao === 'clicar') xdo([...v, 'click', '1'])
    else if (o.acao === 'duplo') xdo([...v, 'click', '--repeat', '2', '1'])
    else if (o.acao === 'direito') xdo([...v, 'click', '3'])
    else if (o.acao === 'arrastar' && o.ate)
      xdo([...v, 'mousedown', '1', ...go(o.ate.x, o.ate.y), 'mouseup', '1'])
    else if (o.acao === 'rolar') {
      const b = { cima: '4', baixo: '5', esquerda: '6', direita: '7' }[o.direcao ?? 'baixo'] ?? '5'
      xdo([...v, 'click', '--repeat', String(Math.min(30, Math.max(1, o.quantidade ?? 5))), b])
    } else throw new Error(t('mouse.unknown', { acao: o.acao }))
  },
  teclas(combos: string[]) {
    xdo(['key', '--', ...combos])
  },
  texto(t: string) {
    xdo(['type', '--delay', '8', '--', t])
  },
}

const driver = only === 'darwin' ? mac : only === 'win32' ? win : linux

export class Computer {
  private navegadores = new Map<string, Browser>()
  private usoDosNavegadores = new BrowserUse()
  private fechaParados = setInterval(() => {
    for (const agent of this.usoDosNavegadores.idle()) this.desliga(agent)
  }, 60_000)
  private filaDoMouseETeclado: Promise<unknown> = Promise.resolve()

  constructor(
    private raiz: string,
    private avisaQuemUsa: (agent: string, action: string) => void = () => {},
    private guard: Guard | null = null,
  ) {
    this.fechaParados.unref?.()
  }

  private time<T>(agent: string, action: string, f: () => T | Promise<T>): Promise<T> {
    const r = this.filaDoMouseETeclado.then(() => {
      this.avisaQuemUsa(agent, action)
      return f()
    })
    this.filaDoMouseETeclado = r.catch(() => {})
    return r
  }

  pasta(agent: string) {
    const p = join(this.raiz, 'agentes', agent.replace(/[^a-zA-Z0-9_-]/g, ''))
    mkdirSync(p, { recursive: true })
    return p
  }

  display(_agent: string): number | null {
    return null
  }

  foto(agent: string) {
    return this.time(agent, 'viu a tela', () => driver.foto())
  }

  miniatura(_agent: string, _width?: number): Promise<null> {
    return Promise.resolve(null)
  }

  nomeia(_agent: string, _name: string) {}

  mouse(agent: string, o: Mouse) {
    return this.time(agent, `mouse: ${o.acao}`, () => {
      driver.mouse(o)
      return { ok: true }
    })
  }

  teclado(agent: string, o: { texto?: string | undefined; teclas?: string | undefined }) {
    return this.time(agent, 'teclado', () => {
      if (o.texto) driver.texto(o.texto)
      if (o.teclas) driver.teclas(o.teclas.split(/\s+/).filter(Boolean))
      return { ok: true }
    })
  }

  navegador(agent: string, url: string) {
    return this.time(agent, `abriu ${url}`, async () => {
      this.usoDosNavegadores.touch(agent)
      const bin = findBrowser()
      if (!bin) throw new Error(t('browser.noChrome'))
      const profile = this.guard?.state('perfis', agent) ?? join(this.pasta(agent), '.navegador')
      const args = [`--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', url]
      const open = this.navegadores.get(agent)
      if (open?.aberto) {
        try {
          await open.abre(url)
          return { ok: true }
        } catch {
          open.kill()
          await Bun.sleep(500)
        }
      }
      const proxy = proxyArgs(await proxyPort(agent, destinationsFor(agent)))
      this.navegadores.set(agent, launchBrowser(bin, [...proxy, ...args], undefined, networkFilter(agent)))
      await Bun.sleep(1500)
      return { ok: true }
    })
  }

  fechaNavegador(agent: string) {
    return this.time(agent, 'fechou o navegador', async () => {
      this.desliga(agent)
      await Bun.sleep(500)
      return { ok: true }
    })
  }

  pagina(agent: string, a: PageAction) {
    const nav = this.navegadores.get(agent)
    if (!nav?.aberto) throw new Error(t('browser.notOpen'))
    this.usoDosNavegadores.touch(agent)
    return this.time(agent, t('page.action', { acao: a.acao }), () => inPage(nav, a))
  }

  async abreVnc(_agent: string): Promise<Socket> {
    throw new Error(t('screen.noLive'))
  }

  desliga(agent: string) {
    this.navegadores.get(agent)?.kill()
    this.navegadores.delete(agent)
    this.usoDosNavegadores.forget(agent)
  }

  abertas() {
    return [...this.navegadores.values()].filter((n) => n.aberto).length
  }

  desligaTudo() {
    clearInterval(this.fechaParados)
    for (const a of [...this.navegadores.keys()]) this.desliga(a)
  }
}
