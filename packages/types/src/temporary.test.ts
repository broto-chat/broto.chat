import { afterEach, expect, test } from 'bun:test'
import { existsSync, rmSync } from 'node:fs'
import { temporaryFolder } from './temporary'

const original = process.env.TMPDIR
afterEach(() => {
  if (original === undefined) delete process.env.TMPDIR
  else process.env.TMPDIR = original
})

test('a temporary folder is made even when the process temporary folder was deleted', () => {
  const inherited = temporaryFolder('run-')
  process.env.TMPDIR = inherited
  rmSync(inherited, { recursive: true, force: true })
  const folder = temporaryFolder('broto-claude-')
  try {
    expect(existsSync(folder)).toBe(true)
    expect(folder.startsWith(inherited)).toBe(true)
  } finally {
    rmSync(inherited, { recursive: true, force: true })
  }
})
