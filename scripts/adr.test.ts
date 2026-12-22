import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Two ADRs with the same number already reached main (0131), and one was left out of the table.
const pasta = join(import.meta.dir, '..', 'docs', 'adr')
const arquivos = readdirSync(pasta).filter((a) => /^\d{4}-.+\.md$/.test(a))
const tabela = readFileSync(join(pasta, 'README.md'), 'utf8')

test('each ADR number is used only once', () => {
  const porNumero = new Map<string, string[]>()
  for (const a of arquivos) porNumero.set(a.slice(0, 4), [...(porNumero.get(a.slice(0, 4)) ?? []), a])
  const repetidos = [...porNumero.values()].filter((l) => l.length > 1)
  expect(repetidos).toEqual([])
})

test('every ADR is in the README table, and the table only points to files that exist', () => {
  expect(arquivos.filter((a) => !tabela.includes(`](${a})`))).toEqual([])
  const citados = [...tabela.matchAll(/\]\((\d{4}-[^)]+\.md)\)/g)].map((m) => m[1] as string)
  expect(citados.filter((c) => !arquivos.includes(c))).toEqual([])
})
