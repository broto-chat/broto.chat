import { afterAll, describe, expect, test } from 'bun:test'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { type Context, filesOf, writable } from './common'

const dir = temporaryFolder('broto-reserved-')
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('reserved settings folder', () => {
  test('file tools refuse to write into it, at any depth and in any case', async () => {
    const files = filesOf({ pasta: dir } as Context)
    for (const path of ['.claude/settings.json', '.Claude/x', 'a/.claude/x', './a/../.CLAUDE/x', '.claude'])
      await expect(files.escrever(path, Buffer.from('{}'))).rejects.toThrow('reserved')
    expect(existsSync(join(dir, '.claude'))).toBe(false)
  })

  test('other paths are still written', () => {
    for (const path of ['notes.md', '.claude-notes/x', 'docs/claude/x', '.env.example'])
      expect(writable(dir, path)).toBe(join(dir, path))
  })
})
