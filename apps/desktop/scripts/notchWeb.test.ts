import { expect, test } from 'bun:test'
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { GESTO_DO_AVISO_NOTCH } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { gestosDoNotch, montaNotchWeb } from './notchWeb'

const raiz = join(import.meta.dir, '..', '..', '..')

test('the notch folder carries the page, the tokens and broto-pet.js, all local', () => {
  const pasta = pastaTemporaria('notch-web-')
  try {
    montaNotchWeb(raiz, join(pasta, 'notch-web'))
    const f = readdirSync(join(pasta, 'notch-web'))
    for (const nome of [
      'notch.html',
      'notch.css',
      'notch.js',
      'gestos.js',
      'tokens.css',
      'broto-pet.js',
      'chapeu3d.js',
      'chapeus',
    ])
      expect(f).toContain(nome)
    expect(existsSync(join(pasta, 'notch-web', 'notch.html'))).toBe(true)
    // only the mascot draws: no animation or catalog of its own
    expect(f).not.toContain('vivo.js')
    expect(f).not.toContain('reacoes.js')
  } finally {
    rmSync(pasta, { recursive: true, force: true })
  }
})

test('the notch page opens no network, stores nothing, and never puts outside text in as HTML', () => {
  const web = join(raiz, 'apps', 'desktop', 'notch', 'web')
  const html = readFileSync(join(web, 'notch.html'), 'utf8')
  const js = readFileSync(join(web, 'notch.js'), 'utf8')
  const css = readFileSync(join(web, 'notch.css'), 'utf8')
  // the CSP starts closed: no network (local files only)
  expect(html).toContain("default-src 'none'")
  expect(html).toContain("base-uri 'none'")
  expect(html).toContain("form-action 'none'")
  // only the right hand: the current request, the question answered here, the chat and closing
  expect(js).toContain('All caught up.')
  expect(js).toContain('Tudo em dia.')
  expect(js).toContain("tipo: 'responder'")
  expect(js).toContain("tipo: 'falar'")
  expect(js).toContain("tipo: 'fechar'")
  // the vault notice always sits under the field, and secret-looking text does not go out
  expect(js).toContain('Secrets belong in the vault.')
  expect(js).toContain('Segredos ficam no cofre.')
  expect(js).toContain('pareceSegredo(t)')
  expect(html).not.toMatch(/connect-src[^"]*https?:/)
  // the only address allowed is the SVG namespace name (an identifier, not a connection)
  for (const t of [html, js, css])
    expect(t.replaceAll('http://www.w3.org/2000/svg', '')).not.toMatch(/https?:\/\//)
  expect(js).not.toMatch(
    /fetch\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|innerHTML|insertAdjacentHTML|eval\(/,
  )
})

test('the notch Broto only picks looks and gestures from the mascot catalog', () => {
  const js = readFileSync(join(raiz, 'apps', 'desktop', 'notch', 'web', 'notch.js'), 'utf8')
  // no animation of its own: no animate(), no transform on the Broto, no blink of ours
  expect(js).not.toMatch(/\.animate\(|scaleY|PISCA_/)
  for (const g of ['varre-sala', 'bravo']) expect(js).toContain(`'${g}'`)
})

test('the notch plays the gestures of the app map, with no table of its own', () => {
  const web = join(raiz, 'apps', 'desktop', 'notch', 'web')
  const js = readFileSync(join(web, 'notch.js'), 'utf8')
  const html = readFileSync(join(web, 'notch.html'), 'utf8')
  for (const id of Object.values(GESTO_DO_AVISO_NOTCH)) expect(js).not.toContain(`'${id}'`)
  expect(html.indexOf('gestos.js')).toBeGreaterThan(-1)
  expect(html.indexOf('gestos.js')).toBeLessThan(html.indexOf('notch.js'))
  const alvo: { BROTO_GESTOS?: { aviso: Record<string, string>; espera: string } } = {}
  new Function('globalThis', gestosDoNotch())(alvo)
  expect(alvo.BROTO_GESTOS?.aviso).toEqual(GESTO_DO_AVISO_NOTCH)
  expect(alvo.BROTO_GESTOS?.espera).toBe('espera-resposta')
  expect(js).not.toContain("'espera-resposta'")
})
