import { expect, test } from 'bun:test'
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { buildNotchWeb } from './notchWeb'

const root = join(import.meta.dir, '..', '..', '..')

test('the notch folder carries the page, the tokens and broto-pet.js, all local', () => {
  const folder = temporaryFolder('notch-web-')
  try {
    buildNotchWeb(root, join(folder, 'notch-web'))
    const f = readdirSync(join(folder, 'notch-web'))
    for (const nome of [
      'notch.html',
      'notch.css',
      'notch.js',
      'tokens.css',
      'broto-pet.js',
      'chapeu3d.js',
      'chapeus',
    ])
      expect(f).toContain(nome)
    expect(existsSync(join(folder, 'notch-web', 'notch.html'))).toBe(true)
    // only the mascot draws: no animation or catalog of its own
    expect(f).not.toContain('vivo.js')
    expect(f).not.toContain('reacoes.js')
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('the notch page opens no network, stores nothing, and never puts outside text in as HTML', () => {
  const web = join(root, 'apps', 'desktop', 'notch', 'web')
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
  const js = readFileSync(join(root, 'apps', 'desktop', 'notch', 'web', 'notch.js'), 'utf8')
  // no animation of its own: no animate(), no transform on the Broto, no blink of ours
  expect(js).not.toMatch(/\.animate\(|scaleY|PISCA_/)
  for (const g of ['percebe-alerta', 'orgulhoso', 'murcha', 'varre-sala', 'espera-resposta', 'bravo'])
    expect(js).toContain(`'${g}'`)
})
