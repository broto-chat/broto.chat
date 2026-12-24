import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const web = join(import.meta.dir, '../..')
const css = readFileSync(join(web, 'frame.css'), 'utf8')

test('the focus ring of a page tab stays inside the strip that clips it', () => {
  expect(css).toMatch(/\.abas-pagina button:focus-visible \{\s*outline-offset: -2px;/)
})

test('the chosen role tab is announced, not only painted', () => {
  const tela = readFileSync(join(web, 'funcoes/ajustes/Cargos.tsx'), 'utf8')
  expect(tela).toContain("aria-current={aba === k ? 'true' : undefined}")
})
