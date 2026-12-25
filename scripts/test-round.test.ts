import { expect, test } from 'bun:test'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { temporaryFolder } from '../packages/types/src/temporary'
import { deadRounds, openRound, ROUND_PREFIX } from './test-round'

test('a test temporary folder is born inside the run folder', () => {
  const folder = temporaryFolder('broto-rodada-')
  expect(folder.startsWith(tmpdir())).toBe(true)
  expect(tmpdir()).toContain(ROUND_PREFIX)
})

test('only the run of a dead process is deleted', () => {
  const names = [`${ROUND_PREFIX}10-abc`, `${ROUND_PREFIX}20-def`, 'broto-outra-30-x', 'instalar-1']
  expect(deadRounds(names, (pid) => pid === 20)).toEqual([`${ROUND_PREFIX}10-abc`])
})

test('the run points the temp dir to its folder and deletes everything on close', () => {
  const base = temporaryFolder('broto-base-')
  mkdirSync(join(base, `${ROUND_PREFIX}999999-velha`))
  const before = tmpdir()
  const { pasta, fecha } = openRound(base, () => false)
  expect(readdirSync(base)).toEqual([pasta.slice(base.length + 1)])
  expect(tmpdir()).toBe(pasta)
  temporaryFolder('broto-dentro-')
  fecha()
  expect(tmpdir()).toBe(before)
  expect(existsSync(pasta)).toBe(false)
  expect(readdirSync(base)).toEqual([])
})
