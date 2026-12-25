import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Two ADRs with the same number already reached main (0131), and one was left out of the table.
const folder = join(import.meta.dir, '..', 'docs', 'adr')
const files = readdirSync(folder).filter((a) => /^\d{4}-.+\.md$/.test(a))
const table = readFileSync(join(folder, 'README.md'), 'utf8')

test('each ADR number is used only once', () => {
  const byNumber = new Map<string, string[]>()
  for (const a of files) byNumber.set(a.slice(0, 4), [...(byNumber.get(a.slice(0, 4)) ?? []), a])
  const repetidos = [...byNumber.values()].filter((l) => l.length > 1)
  expect(repetidos).toEqual([])
})

test('every ADR is in the README table, and the table only points to files that exist', () => {
  expect(files.filter((a) => !table.includes(`](${a})`))).toEqual([])
  const cited = [...table.matchAll(/\]\((\d{4}-[^)]+\.md)\)/g)].map((m) => m[1] as string)
  expect(cited.filter((c) => !files.includes(c))).toEqual([])
})
