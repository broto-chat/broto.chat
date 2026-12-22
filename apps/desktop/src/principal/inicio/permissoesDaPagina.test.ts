import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// System audio for meetings comes through getDisplayMedia, which Chromium requests as
// "display-capture". Denied here, the meeting only hears the microphone and macOS never even asks.
test('the Broto page can request system audio (display-capture)', () => {
  const main = readFileSync(join(import.meta.dir, 'main.ts'), 'utf8')
  const lista = main.match(/const PERMISSOES_DA_PAGINA: string\[\] = \[([^\]]*)\]/)?.[1] ?? ''
  expect(lista).toContain("'display-capture'")
  expect(lista).toContain("'media'")
  expect(main).toContain('PERMISSOES_DA_PAGINA.includes(permissao)')
})
