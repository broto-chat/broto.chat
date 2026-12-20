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

describe('área de trabalho do agente', () => {
  test('barra em cima e doca com navegador, arquivos e terminal', () => {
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

  test('sem composição de janelas e sem sincronia vertical: sobre VNC só gastariam CPU', () => {
    const h = home()
    preparaVisual(visual(h))
    const janelas = xf(h, 'xfwm4.xml')
    expect(janelas).toContain('name="use_compositing" type="bool" value="false"')
    expect(janelas).toContain('name="vblank_mode" type="string" value="off"')
  })

  test('o que a pessoa mudar fica: só reescreve quando muda a versão do visual', () => {
    const h = home()
    preparaVisual(visual(h))
    const arq = join(h, '.config', 'xfce4', 'xfconf', 'xfce-perchannel-xml', 'xfwm4.xml')
    writeFileSync(arq, 'da pessoa')
    preparaVisual(visual(h))
    expect(readFileSync(arq, 'utf8')).toBe('da pessoa')
  })

  test('a página inicial é local e o nome do agente não vira HTML', () => {
    const p = paginaInicial('<b>Lia</b>')
    expect(p).toContain('Computador de &lt;b&gt;Lia&lt;/b&gt;')
    expect(p).not.toMatch(/<script|<link|https?:\/\/[^'"]*\.(js|css)/)
  })

  test('caminho com aspas, crase, cifrão ou barra não vira comando na linha Exec do atalho', () => {
    const h = join(home(), 'a"b`c$(d)\\e')
    preparaVisual(visual(h))
    const arquivos = readFileSync(
      join(h, '.config', 'xfce4', 'panel', 'launcher-12', 'arquivos.desktop'),
      'utf8',
    )
    expect(arquivos).toContain(`Exec=thunar "${h.replace(/(["`$\\])/g, '\\$1')}"`)
    expect(arquivos).toContain('a\\"b\\`c\\$(d)\\\\e')
  })

  test('atalho no formato do menu de aplicativos', () => {
    expect(atalho({ nome: 'Terminal', exec: 'xfce4-terminal', icone: 'org.xfce.terminal' })).toContain(
      '[Desktop Entry]\nVersion=1.0\nType=Application\nName=Terminal',
    )
  })

  test('os pacotes da tela incluem a área de trabalho completa', () => {
    expect(PACOTES_TELA).toContain('tigervnc-standalone-server')
    for (const p of ['xfwm4', 'xfce4-panel', 'xfdesktop4', 'thunar', 'xfce4-terminal', 'dbus-x11'])
      expect(PACOTES_AREA).toContain(p)
  })
})
