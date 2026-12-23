import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { type Subprocess, spawn, spawnSync } from 'bun'
import { t } from './i18n'

export const tem = (prog: string) => spawnSync(['sh', '-c', `command -v ${prog}`]).exitCode === 0

export const PACOTES_TELA = [
  'tigervnc-standalone-server',
  'openbox',
  'xdotool',
  'imagemagick',
  'x11-xserver-utils',
  'fonts-noto-core',
  'fonts-noto-color-emoji',
]

export const PACOTES_AREA = [
  'xfwm4',
  'xfce4-panel',
  'xfdesktop4',
  'xfce4-settings',
  'thunar',
  'xfce4-terminal',
  'dbus-x11',
  'adwaita-icon-theme',
  'gnome-themes-extra',
  'elementary-xfce-icon-theme',
]

export const PECAS = ['xfwm4', 'xfce4-panel', 'xfdesktop', 'xfsettingsd', 'dbus-launch'] as const

export const temAreaCompleta = () => PECAS.every(tem)

const VERSAO_VISUAL = '1'

interface Visual {
  home: string
  nome: string
  navegador: string | null
  perfil: string
  largura: number
  altura: number
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const escreve = (arq: string, txt: string) => {
  mkdirSync(dirname(arq), { recursive: true })
  writeFileSync(arq, txt)
}

const xml = (canal: string, corpo: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<channel name="${canal}" version="1.0">\n${corpo}\n</channel>\n`

const rgba = (r: number, g: number, b: number, a = 1) =>
  `<value type="double" value="${r}"/><value type="double" value="${g}"/><value type="double" value="${b}"/><value type="double" value="${a}"/>`

export function atalho(o: { nome: string; exec: string; icone: string; comentario?: string }) {
  return [
    '[Desktop Entry]',
    'Version=1.0',
    'Type=Application',
    `Name=${o.nome}`,
    `Comment=${o.comentario ?? o.nome}`,
    `Exec=${o.exec}`,
    `Icon=${o.icone}`,
    'Terminal=false',
    'StartupNotify=true',
    '',
  ].join('\n')
}

const entreAspasNaLinhaExec = (s: string) => `"${s.replace(/(["`$\\])/g, '\\$1')}"`

export function paginaInicial(nome: string) {
  return `<!doctype html>
<html lang="${t('home.lang')}"><head><meta charset="utf-8"><title>${t('home.title')}</title>
<style>
  html,body{margin:0;height:100%;font-family:"Noto Sans",system-ui,sans-serif;background:#111317;color:#eceff3}
  main{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px}
  .marca{display:flex;align-items:center;gap:12px;font-size:28px;font-weight:600;letter-spacing:-.01em}
  .flor{width:40px;height:40px}
  form{width:min(560px,80vw)}
  input{width:100%;box-sizing:border-box;padding:14px 18px;border-radius:999px;border:1px solid #2c313a;background:#1a1d23;color:inherit;font-size:16px;outline:none}
  input:focus{border-color:#4f8cff}
  p{margin:0;color:#8b93a1;font-size:14px}
</style></head>
<body><main>
  <div class="marca"><svg class="flor" viewBox="0 0 40 40" aria-hidden="true">
    <circle cx="20" cy="13" r="8" fill="#7fd6c2" opacity=".85"/><circle cx="12" cy="22" r="8" fill="#8fb8ff" opacity=".8"/>
    <circle cx="28" cy="22" r="8" fill="#c7a7ff" opacity=".8"/><circle cx="20" cy="21" r="4" fill="#fff4d6"/></svg>
    ${esc(t('home.computerOf', { nome }))}</div>
  <form onsubmit="var v=this.q.value.trim();if(!v)return false;location.href=/^[a-z]+:\\/\\//i.test(v)||/^[^\\s]+\\.[^\\s]+$/.test(v)?(/^[a-z]+:/i.test(v)?v:'https://'+v):'https://duckduckgo.com/?q='+encodeURIComponent(v);return false">
    <input name="q" placeholder="${t('home.placeholder')}" autofocus>
  </form>
  <p>${t('home.visible')}</p>
</main></body></html>
`
}

export function preparaVisual(v: Visual) {
  const marca = join(v.home, '.config', 'broto-area', 'versao')
  if (existsSync(marca) && readFileSync(marca, 'utf8').trim() === VERSAO_VISUAL) return
  const cfg = join(v.home, '.config')
  const xf = join(cfg, 'xfce4', 'xfconf', 'xfce-perchannel-xml')
  const inicio = join(v.home, '.config', 'broto-area', 'inicio.html')
  escreve(inicio, paginaInicial(v.nome))
  const papel = join(v.home, '.config', 'broto-area', 'papel.png')
  const temPapel = desenhaPapel(papel, v.largura, v.altura)

  escreve(
    join(xf, 'xfwm4.xml'),
    xml(
      'xfwm4',
      `  <property name="general" type="empty">
    <property name="theme" type="string" value="Default"/>
    <property name="title_font" type="string" value="Noto Sans Bold 10"/>
    <property name="button_layout" type="string" value="O|HMC"/>
    <property name="use_compositing" type="bool" value="false"/>
    <property name="vblank_mode" type="string" value="off"/>
    <property name="workspace_count" type="int" value="1"/>
    <property name="placement_mode" type="string" value="center"/>
    <property name="click_to_focus" type="bool" value="true"/>
    <property name="wrap_windows" type="bool" value="false"/>
  </property>`,
    ),
  )
  escreve(
    join(xf, 'xsettings.xml'),
    xml(
      'xsettings',
      `  <property name="Net" type="empty">
    <property name="ThemeName" type="string" value="${existsSync('/usr/share/themes/Adwaita-dark') ? 'Adwaita-dark' : 'Adwaita'}"/>
    <property name="IconThemeName" type="string" value="${tem('thunar') && existsSync('/usr/share/icons/elementary-xfce-dark') ? 'elementary-xfce-dark' : 'Adwaita'}"/>
    <property name="EnableEventSounds" type="bool" value="false"/>
  </property>
  <property name="Gtk" type="empty">
    <property name="FontName" type="string" value="Noto Sans 10"/>
    <property name="MonospaceFontName" type="string" value="Noto Sans Mono 10"/>
    <property name="CursorThemeName" type="string" value="Adwaita"/>
  </property>
  <property name="Xft" type="empty">
    <property name="Antialias" type="int" value="1"/>
    <property name="HintStyle" type="string" value="hintslight"/>
    <property name="RGBA" type="string" value="rgb"/>
  </property>`,
    ),
  )
  const fundo = (monitor: string) => `      <property name="${monitor}" type="empty">
        <property name="workspace0" type="empty">
          <property name="color-style" type="int" value="${temPapel ? 0 : 2}"/>
          <property name="rgba1" type="array">${rgba(0.11, 0.15, 0.2)}</property>
          <property name="rgba2" type="array">${rgba(0.05, 0.06, 0.07)}</property>
          <property name="image-style" type="int" value="${temPapel ? 5 : 0}"/>
          ${temPapel ? `<property name="last-image" type="string" value="${esc(papel)}"/>` : ''}
        </property>
      </property>`
  escreve(
    join(xf, 'xfce4-desktop.xml'),
    xml(
      'xfce4-desktop',
      `  <property name="backdrop" type="empty">
    <property name="screen0" type="empty">
${['monitorVNC-0', 'monitor0', 'monitorscreen'].map(fundo).join('\n')}
    </property>
  </property>
  <property name="desktop-icons" type="empty">
    <property name="style" type="int" value="2"/>
    <property name="icon-size" type="uint" value="48"/>
    <property name="file-icons" type="empty">
      <property name="show-home" type="bool" value="true"/>
      <property name="show-filesystem" type="bool" value="false"/>
      <property name="show-removable" type="bool" value="false"/>
      <property name="show-trash" type="bool" value="false"/>
    </property>
  </property>
  <property name="desktop-menu" type="empty">
    <property name="show" type="bool" value="true"/>
  </property>`,
    ),
  )

  const lancadores = [
    {
      id: 11,
      arq: 'navegador.desktop',
      txt: v.navegador
        ? atalho({
            nome: 'Navegador',
            exec: `${v.navegador} ${entreAspasNaLinhaExec(`--user-data-dir=${v.perfil}`)} --no-first-run --no-default-browser-check --password-store=basic --test-type ${process.getuid?.() === 0 ? '--no-sandbox ' : ''}${entreAspasNaLinhaExec(`file://${inicio}`)}`,
            icone: iconeDoNavegador(v.navegador),
          })
        : null,
    },
    {
      id: 12,
      arq: 'arquivos.desktop',
      txt: atalho({
        nome: 'Arquivos',
        exec: `thunar ${entreAspasNaLinhaExec(v.home)}`,
        icone: 'org.xfce.thunar',
      }),
    },
    {
      id: 13,
      arq: 'terminal.desktop',
      txt: tem('xfce4-terminal')
        ? atalho({
            nome: 'Terminal',
            exec: `xfce4-terminal ${entreAspasNaLinhaExec(`--working-directory=${v.home}`)}`,
            icone: 'org.xfce.terminal',
          })
        : null,
    },
  ].filter((l): l is { id: number; arq: string; txt: string } => Boolean(l.txt))
  for (const l of lancadores) escreve(join(cfg, 'xfce4', 'panel', `launcher-${l.id}`, l.arq), l.txt)
  const plugin = (id: number, tipo: string, extra = '') =>
    `    <property name="plugin-${id}" type="string" value="${tipo}">${extra}</property>`
  escreve(
    join(xf, 'xfce4-panel.xml'),
    xml(
      'xfce4-panel',
      `  <property name="configver" type="int" value="2"/>
  <property name="panels" type="array">
    <value type="int" value="1"/>
    <value type="int" value="2"/>
    <property name="dark-mode" type="bool" value="true"/>
    <property name="panel-1" type="empty">
      <property name="position" type="string" value="p=6;x=0;y=0"/>
      <property name="length" type="double" value="100"/>
      <property name="position-locked" type="bool" value="true"/>
      <property name="size" type="uint" value="28"/>
      <property name="icon-size" type="uint" value="16"/>
      <property name="background-style" type="uint" value="1"/>
      <property name="background-rgba" type="array">${rgba(0.07, 0.08, 0.09, 0.96)}</property>
      <property name="plugin-ids" type="array">
        <value type="int" value="1"/><value type="int" value="2"/><value type="int" value="3"/><value type="int" value="4"/>
      </property>
    </property>
    <property name="panel-2" type="empty">
      <property name="position" type="string" value="p=10;x=0;y=0"/>
      <property name="length" type="double" value="1"/>
      <property name="length-adjust" type="bool" value="true"/>
      <property name="position-locked" type="bool" value="true"/>
      <property name="size" type="uint" value="52"/>
      <property name="icon-size" type="uint" value="36"/>
      <property name="background-style" type="uint" value="1"/>
      <property name="background-rgba" type="array">${rgba(0.1, 0.11, 0.13, 0.92)}</property>
      <property name="plugin-ids" type="array">
        ${lancadores.map((l) => `<value type="int" value="${l.id}"/>`).join('')}
      </property>
    </property>
  </property>
  <property name="plugins" type="empty">
${plugin(1, 'applicationsmenu', '<property name="button-title" type="string" value="Aplicativos"/><property name="show-button-title" type="bool" value="true"/>')}
${plugin(2, 'tasklist', '<property name="show-labels" type="bool" value="true"/><property name="flat-buttons" type="bool" value="true"/>')}
${plugin(3, 'separator', '<property name="expand" type="bool" value="true"/><property name="style" type="uint" value="0"/>')}
${plugin(4, 'clock', '<property name="digital-format" type="string" value="%d %b  %H:%M"/><property name="mode" type="uint" value="2"/>')}
${lancadores.map((l) => plugin(l.id, 'launcher', `<property name="items" type="array"><value type="string" value="${l.arq}"/></property>`)).join('\n')}
  </property>`,
    ),
  )
  escreve(
    join(cfg, 'gtk-3.0', 'settings.ini'),
    '[Settings]\ngtk-application-prefer-dark-theme=1\ngtk-font-name=Noto Sans 10\n',
  )
  escreve(marca, VERSAO_VISUAL)
}

function iconeDoNavegador(bin: string) {
  for (const arq of [
    '/opt/google/chrome/product_logo_128.png',
    '/opt/google/chrome/product_logo_64.png',
    '/usr/share/icons/hicolor/128x128/apps/chromium.png',
  ])
    if (existsSync(arq)) return arq
  return bin.includes('chromium') ? 'chromium' : 'web-browser'
}

function desenhaPapel(arq: string, largura: number, altura: number) {
  if (existsSync(arq)) return true
  const magick = tem('magick') ? ['magick'] : tem('convert') ? ['convert'] : null
  if (!magick) return false
  mkdirSync(dirname(arq), { recursive: true })
  const cx = Math.round(largura * 0.72)
  const cy = Math.round(altura * 0.42)
  const r = Math.round(Math.min(largura, altura) * 0.16)
  const petala = (dx: number, dy: number, cor: string) => [
    '-fill',
    cor,
    '-draw',
    `circle ${cx + dx},${cy + dy} ${cx + dx + r},${cy + dy}`,
  ]
  const p = spawnSync([
    ...magick,
    '-size',
    `${largura}x${altura}`,
    'radial-gradient:#1d2a38-#0c0e11',
    ...petala(0, -Math.round(r * 0.75), '#7fd6c214'),
    ...petala(-Math.round(r * 0.72), Math.round(r * 0.35), '#8fb8ff14'),
    ...petala(Math.round(r * 0.72), Math.round(r * 0.35), '#c7a7ff14'),
    '-fill',
    '#fff4d61c',
    '-draw',
    `circle ${cx},${cy} ${cx + Math.round(r * 0.32)},${cy}`,
    '-blur',
    '0x18',
    `png:${arq}`,
  ])
  return p.exitCode === 0 && existsSync(arq)
}

interface Peca {
  nome: string
  cmd: string[]
  proc: Subprocess | null
  quedas: number[]
}

export class Sessao {
  private pecas: Peca[] = []
  private dbusPid: number | null = null
  private fim = false
  env: Record<string, string | undefined>

  constructor(env: Record<string, string | undefined>) {
    this.env = { ...env, XDG_CURRENT_DESKTOP: 'XFCE', XDG_SESSION_DESKTOP: 'xfce', NO_AT_BRIDGE: '1' }
  }

  async liga() {
    const db = spawnSync(['dbus-launch', '--sh-syntax'], { env: this.env })
    const saida = db.stdout.toString()
    const end = saida.match(/DBUS_SESSION_BUS_ADDRESS='([^']+)'/)?.[1]
    const pid = Number(saida.match(/DBUS_SESSION_BUS_PID=(\d+)/)?.[1] ?? 0)
    if (end) this.env.DBUS_SESSION_BUS_ADDRESS = end
    if (pid) this.dbusPid = pid
    for (const [nome, cmd] of [
      ['xfsettingsd', ['xfsettingsd', '--no-daemon', '--replace']],
      ['xfwm4', ['xfwm4', '--replace']],
      ['xfdesktop', ['xfdesktop']],
      ['xfce4-panel', ['xfce4-panel']],
    ] as const) {
      const p: Peca = { nome, cmd: [...cmd], proc: null, quedas: [] }
      this.pecas.push(p)
      this.sobe(p)
      if (nome === 'xfsettingsd') await Bun.sleep(600)
    }
  }

  private sobe(p: Peca) {
    if (this.fim) return
    const proc = spawn(p.cmd, { env: this.env, stdout: 'ignore', stderr: 'ignore' })
    p.proc = proc
    proc.exited.then(() => {
      if (this.fim || p.proc !== proc) return
      const t = Date.now()
      p.quedas = [...p.quedas.filter((x) => t - x < 10 * 60_000), t]
      if (p.quedas.length <= 3) setTimeout(() => this.sobe(p), 1000)
    })
  }

  vivas() {
    return this.pecas.filter((p) => p.proc && p.proc.exitCode === null).map((p) => p.nome)
  }

  desliga() {
    this.fim = true
    for (const p of this.pecas) p.proc?.kill()
    if (this.dbusPid) {
      try {
        process.kill(this.dbusPid)
      } catch {}
    }
  }
}
