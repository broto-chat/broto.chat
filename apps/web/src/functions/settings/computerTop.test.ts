import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const css = readFileSync(join(import.meta.dir, '../../settings.css'), 'utf8')

test('the computer header stays in a row, so the icon never covers the name', () => {
  expect(css).toMatch(
    /\.pagina-ajustes \.ajustes-conteudo > \.ajustes-topo\.computador-topo \{\s*display: flex;\s*\}/,
  )
})
