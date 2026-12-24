import { describe, expect, test } from 'bun:test'
import { realpathSync, rmSync } from 'node:fs'
import { temporaryFolder } from '@broto/types/temporary'
import fc from 'fast-check'
import { patchId } from './patchId'

const folder = realpathSync(temporaryFolder('broto-patch-fuzz-'))
process.on('exit', () => rmSync(folder, { recursive: true, force: true }))
const env = { PATH: process.env.PATH ?? '', HOME: folder, GIT_CONFIG_NOSYSTEM: '1' }

const ofGit = (diff: string) => {
  const p = Bun.spawnSync(['git', 'patch-id', '--stable'], { cwd: folder, env, stdin: Buffer.from(diff) })
  return `${p.stdout}`.split(' ')[0] || null
}

interface Snippet {
  inicio: number
  linhas: [' ' | '-' | '+', string][]
}
interface FileEntry {
  nome: string
  indice: string
  trechos: Snippet[]
}

const content = fc.stringMatching(/^[a-z0-9{}();=.]( ?[a-z0-9{}();=.\t]){0,12}$/)
const line = fc.tuple(fc.constantFrom<' ' | '-' | '+'>(' ', '-', '+'), content)
const snippet = fc.record({
  inicio: fc.integer({ min: 1, max: 900 }),
  linhas: fc.array(line, { minLength: 1, maxLength: 8 }).filter((l) => l.some(([s]) => s !== ' ')),
})
const hexa = fc.stringMatching(/^[0-9a-f]{7}$/)
const files = fc.uniqueArray(
  fc.record({
    nome: fc.stringMatching(/^[a-z]{1,8}\.ts$/),
    indice: hexa,
    trechos: fc.array(snippet, { minLength: 1, maxLength: 3 }),
  }),
  { minLength: 1, maxLength: 4, selector: (a) => a.nome },
)

const write = (list: FileEntry[]) =>
  list
    .flatMap((a) => [
      `diff --git a/${a.nome} b/${a.nome}`,
      `index ${a.indice}..${[...a.indice].reverse().join('')} 100644`,
      `--- a/${a.nome}`,
      `+++ b/${a.nome}`,
      ...a.trechos.flatMap((t) => {
        const before = t.linhas.filter(([s]) => s !== '+').length
        const after = t.linhas.filter(([s]) => s !== '-').length
        return [`@@ -${t.inicio},${before} +${t.inicio},${after} @@`, ...t.linhas.map(([s, c]) => `${s}${c}`)]
      }),
    ])
    .map((l) => `${l}\n`)
    .join('')

describe('patch-id fuzz', () => {
  test('same as git patch-id --stable on random diffs', () => {
    fc.assert(
      fc.property(files, (list) => {
        const diff = write(list)
        expect(patchId(diff)).toBe(ofGit(diff))
      }),
      { numRuns: 60 },
    )
  }, 30_000)

  test('does not change with file order, hunk position or index ids', () => {
    fc.assert(
      fc.property(files, fc.integer({ min: 1, max: 500 }), hexa, (list, detour, other) => {
        const touched = [...list].reverse().map((a) => ({
          ...a,
          indice: other,
          trechos: a.trechos.map((t) => ({ ...t, inicio: t.inicio + detour })),
        }))
        expect(patchId(write(touched))).toBe(patchId(write(list)))
      }),
    )
  })

  test('does not change with spaces inside lines', () => {
    fc.assert(
      fc.property(files, (list) => {
        const spaced = list.map((a) => ({
          ...a,
          trechos: a.trechos.map((t) => ({
            ...t,
            linhas: t.linhas.map(([s, c]): [' ' | '-' | '+', string] => [s, `  ${c.split('').join(' ')}\t`]),
          })),
        }))
        expect(patchId(write(spaced))).toBe(patchId(write(list)))
      }),
    )
  })

  test('one extra line changes the patch-id', () => {
    fc.assert(
      fc.property(files, content, (list, extra) => {
        const [first, ...rest] = list as [FileEntry, ...FileEntry[]]
        const [t, ...other] = first.trechos as [Snippet, ...Snippet[]]
        const more = [
          { ...first, trechos: [{ ...t, linhas: [...t.linhas, ['+', `${extra}x`]] }, ...other] },
          ...rest,
        ]
        expect(patchId(write(more as FileEntry[]))).not.toBe(patchId(write(list)))
      }),
    )
  })
})
