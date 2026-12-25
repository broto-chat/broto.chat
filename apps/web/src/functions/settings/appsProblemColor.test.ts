import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const web = join(import.meta.dir, '../..')

test('an app with a problem keeps the error color over the muted row text', () => {
  const css = readFileSync(join(web, 'settings.css'), 'utf8')
  expect(css).toMatch(
    /\.ajustes-conteudo \.linha-app \.item-sub\.papel-texto-erro \{\s*color: var\(--erro\);/,
  )
})
