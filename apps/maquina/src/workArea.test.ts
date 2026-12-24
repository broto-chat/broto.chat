import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { AREA_PACKAGES, initialPage, prepareVisual, SCREEN_PACKAGES, shortcut } from './workArea'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

const home = () => {
  const p = temporaryFolder('broto-area-')
  folders.push(p)
  return p
}

const visual = (h: string, name = 'Lia') => ({
  home: h,
  nome: name,
  navegador: '/usr/bin/google-chrome',
  perfil: join(h, '.navegador'),
  largura: 1280,
  altura: 800,
})

const xf = (h: string, file: string) =>
  readFileSync(join(h, '.config', 'xfce4', 'xfconf', 'xfce-perchannel-xml', file), 'utf8')

describe('agent desktop', () => {
  test('top bar and dock with browser, files and terminal', () => {
    const h = home()
    prepareVisual(visual(h))
    const panel = xf(h, 'xfce4-panel.xml')
    expect(panel).toContain('value="p=6;x=0;y=0"')
    expect(panel).toContain('value="p=10;x=0;y=0"')
    for (const type of ['applicationsmenu', 'tasklist', 'clock', 'launcher']) expect(panel).toContain(type)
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
    prepareVisual(visual(h))
    const windows = xf(h, 'xfwm4.xml')
    expect(windows).toContain('name="use_compositing" type="bool" value="false"')
    expect(windows).toContain('name="vblank_mode" type="string" value="off"')
  })

  test('what the person changes stays: only rewrites when the look version changes', () => {
    const h = home()
    prepareVisual(visual(h))
    const file = join(h, '.config', 'xfce4', 'xfconf', 'xfce-perchannel-xml', 'xfwm4.xml')
    writeFileSync(file, 'da pessoa')
    prepareVisual(visual(h))
    expect(readFileSync(file, 'utf8')).toBe('da pessoa')
  })

  test('the home page is local and the agent name does not become HTML', () => {
    const p = initialPage('<b>Lia</b>')
    expect(p).toContain("&lt;b&gt;Lia&lt;/b&gt;'s computer")
    expect(p).not.toMatch(/<script|<link|https?:\/\/[^'"]*\.(js|css)/)
  })

  test('a path with quotes, backtick, dollar sign or backslash does not become a command in the shortcut Exec line', () => {
    const h = join(home(), 'a"b`c$(d)\\e')
    prepareVisual(visual(h))
    const files = readFileSync(
      join(h, '.config', 'xfce4', 'panel', 'launcher-12', 'arquivos.desktop'),
      'utf8',
    )
    expect(files).toContain(`Exec=thunar "${h.replace(/(["`$\\])/g, '\\$1')}"`)
    expect(files).toContain('a\\"b\\`c\\$(d)\\\\e')
  })

  test('shortcut in the application menu format', () => {
    expect(shortcut({ nome: 'Terminal', exec: 'xfce4-terminal', icone: 'org.xfce.terminal' })).toContain(
      '[Desktop Entry]\nVersion=1.0\nType=Application\nName=Terminal',
    )
  })

  test('the screen packages include the full desktop', () => {
    expect(SCREEN_PACKAGES).toContain('tigervnc-standalone-server')
    for (const p of ['xfwm4', 'xfce4-panel', 'xfdesktop4', 'thunar', 'xfce4-terminal', 'dbus-x11'])
      expect(AREA_PACKAGES).toContain(p)
  })
})
