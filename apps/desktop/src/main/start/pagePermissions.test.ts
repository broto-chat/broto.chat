import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// System audio for meetings comes through getDisplayMedia, which Chromium requests as
// "display-capture". Denied here, the meeting only hears the microphone and macOS never even asks.
test('the Broto page can request system audio (display-capture)', () => {
  const main = readFileSync(join(import.meta.dir, 'main.ts'), 'utf8')
  const list = main.match(/const PAGE_PERMISSIONS: string\[\] = \[([^\]]*)\]/)?.[1] ?? ''
  expect(list).toContain("'display-capture'")
  expect(list).toContain("'media'")
  expect(main).toContain('PAGE_PERMISSIONS.includes(permission)')
})
