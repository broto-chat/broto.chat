import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const web = join(import.meta.dir, '../..')

test('settings sizing never reaches the dialog backdrop', () => {
  for (const file of ['settings.css', 'frame.css', 'style.css']) {
    const css = readFileSync(join(web, file), 'utf8')
    expect(css).not.toMatch(/\.ajustes-conteudo > \*\s*[,{]/)
  }
})
