import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { atalho, PACOTES_AREA, PACOTES_TELA, paginaInicial, preparaVisual } from './areaDeTrabalho'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

const home = () => {
  const p = pastaTemporaria('broto-area-')
  pastas.push(p)
  return p
}

const visual = (h: string, nome = 'Lia') => ({
  home: h,
  nome,
  navegador: '/usr/bin/google-chrome',
  perfil: join(h, '.navegador'),
  largura: 1280,
  altura: 800,
})

const xf = (h: string, arq: string) =>
  readFileSync(join(h, '.config', 'xfce4', 'xfconf', 'xfce-perchannel-xml', arq), 'utf8')

describe('agent desktop', () => {
  test('top bar and dock with browser, files and terminal', () => {
    const h = home()
    preparaVisual(visual(h))
    const painel = xf(h, 'xfce4-panel.xml')
    expect(painel).toContain('value="p=6;x=0;y=0"')
    expect(painel).toContain('value="p=10;x=0;y=0"')
    for (const tipo of ['applicationsmenu', 'tasklist', 'clock', 'launcher']) expect(painel).toContain(tipo)
    const doca = readFileSync(
      join(h, '.config', 'xfce4', 'panel', 'launcher-11', 'navegador.desktop'),
      'utf8',
    )
    // o atalho abre o mesmo perfil do agente: os logins são os dele
    expect(doca).toContain(`--user-data-dir=${join(h, '.navegador')}`)
    expect(doca).toContain('broto-area/inicio.html')
    expect(existsSync(join(h, '.config', 'xfce4', 'panel', 'launcher-12', 'arquivos.desktop'))).toBe(true)
  })

  test('no window compositing and no vertical sync: over VNC they would only burn CPU', () => {
    const h = home()
    preparaVisual(visual(h))
    const janelas = xf(h, 'xfwm4.xml')
    expect(janelas).toContain('name="use_compositing" type="bool" value="false"')
    expect(janelas).toContain('name="vblank_mode" type="string" value="off"')
  })

  test('what the person changes stays: only rewrites when the look version changes', () => {
    const h = home()
    preparaVisual(visual(h))
    const arq = join(h, '.config', 'xfce4', 'xfconf', 'xfce-perchannel-xml', 'xfwm4.xml')
    writeFileSync(arq, 'da pessoa')
    preparaVisual(visual(h))
    expect(readFileSync(arq, 'utf8')).toBe('da pessoa')
  })

  test('the home page is local and the agent name does not become HTML', () => {
    const p = paginaInicial('<b>Lia</b>')
    expect(p).toContain("&lt;b&gt;Lia&lt;/b&gt;'s computer")
    expect(p).not.toMatch(/<script|<link|https?:\/\/[^'"]*\.(js|css)/)
  })

  test('a path with quotes, backtick, dollar sign or backslash does not become a command in the shortcut Exec line', () => {
    const h = join(home(), 'a"b`c$(d)\\e')
    preparaVisual(visual(h))
    const arquivos = readFileSync(
      join(h, '.config', 'xfce4', 'panel', 'launcher-12', 'arquivos.desktop'),
      'utf8',
    )
    expect(arquivos).toContain(`Exec=thunar "${h.replace(/(["`$\\])/g, '\\$1')}"`)
    expect(arquivos).toContain('a\\"b\\`c\\$(d)\\\\e')
  })

  test('shortcut in the application menu format', () => {
    expect(atalho({ nome: 'Terminal', exec: 'xfce4-terminal', icone: 'org.xfce.terminal' })).toContain(
      '[Desktop Entry]\nVersion=1.0\nType=Application\nName=Terminal',
    )
  })

  test('the screen packages include the full desktop', () => {
    expect(PACOTES_TELA).toContain('tigervnc-standalone-server')
    for (const p of ['xfwm4', 'xfce4-panel', 'xfdesktop4', 'thunar', 'xfce4-terminal', 'dbus-x11'])
      expect(PACOTES_AREA).toContain(p)
  })
})
