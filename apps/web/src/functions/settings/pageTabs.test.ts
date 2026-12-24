import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const web = join(import.meta.dir, '../..')
const css = readFileSync(join(web, 'frame.css'), 'utf8')

test('the focus ring of a page tab stays inside the strip that clips it', () => {
  expect(css).toMatch(/\.abas-pagina button:focus-visible \{\s*outline-offset: -2px;/)
})

test('the chosen role tab is announced, not only painted', () => {
  const screen = readFileSync(join(web, 'functions/settings/Roles.tsx'), 'utf8')
  expect(screen).toContain("aria-current={tab === k ? 'true' : undefined}")
})
