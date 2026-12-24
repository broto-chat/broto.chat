import { describe, expect, test } from 'bun:test'
import { mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { patchId } from './patchId'

const folder = realpathSync(temporaryFolder('broto-patch-'))
process.on('exit', () => rmSync(folder, { recursive: true, force: true }))
const env = { PATH: process.env.PATH ?? '', HOME: folder, GIT_CONFIG_NOSYSTEM: '1' }

const sh = (c: string, cwd: string, input?: string) => {
  const p = Bun.spawnSync(['sh', '-c', c], {
    cwd,
    env,
    stdout: 'pipe',
    stderr: 'pipe',
    ...(input === undefined ? {} : { stdin: Buffer.from(input) }),
  })
  return `${p.stdout}`
}

function repo(name: string) {
  const dir = join(folder, name)
  mkdirSync(dir, { recursive: true })
  sh('git init -q -b main && git config user.email a@b.c && git config user.name a', dir)
  return dir
}

const ofGit = (diff: string, dir: string) => sh('git patch-id --stable', dir, diff).split(' ')[0] || null

describe('content patch-id', () => {
  test('same as git patch-id --stable, across several files, a rename and a new file', () => {
    const dir = repo('igual')
    writeFileSync(join(dir, 'a.ts'), 'um\ndois\ntres\n')
    writeFileSync(join(dir, 'b.ts'), Array.from({ length: 30 }, (_, i) => `linha ${i}`).join('\n'))
    sh('git add -A && git commit -qm base', dir)
    writeFileSync(join(dir, 'a.ts'), 'um\n  dois mudou\ntres\nquatro\n')
    sh('git mv b.ts c.ts', dir)
    writeFileSync(join(dir, 'novo.ts'), 'export const x = 1\n')
    writeFileSync(join(dir, 'bin.dat'), Buffer.from([0, 1, 2, 3, 0, 255]))
    sh('git add -A && git commit -qm mudanca', dir)
    const diff = sh('git diff --no-color --no-ext-diff -M HEAD~1 HEAD', dir)
    expect(diff).toContain('rename from b.ts')
    expect(diff).toContain('Binary files')
    expect(patchId(diff)).toBe(ofGit(diff, dir))
  })

  test('does not change with line position, index ids or file order', () => {
    const um = [
      'diff --git a/x.ts b/x.ts',
      'index 1111111..2222222 100644',
      '--- a/x.ts',
      '+++ b/x.ts',
      '@@ -1,2 +1,2 @@',
      ' a',
      '-b',
      '+c',
      'diff --git a/y.ts b/y.ts',
      'index 3333333..4444444 100644',
      '--- a/y.ts',
      '+++ b/y.ts',
      '@@ -4,1 +4,1 @@',
      '-d',
      '+e',
      '',
    ]
    const moved = um
      .join('\n')
      .replace('@@ -1,2 +1,2 @@', '@@ -10,2 +12,2 @@')
      .replace('1111111..2222222', 'aaaaaaa..bbbbbbb')
    const swapped = [...um.slice(8, 15), ...um.slice(0, 8), ''].join('\n')
    const id = patchId(um.join('\n'))
    expect(id).toMatch(/^[0-9a-f]{40}$/)
    expect(patchId(moved)).toBe(id)
    expect(patchId(swapped)).toBe(id)
    expect(patchId(um.join('\n').replace('+c', '+outro'))).not.toBe(id)
  })

  test('an empty diff has no patch-id', () => {
    expect(patchId('')).toBeNull()
  })
})
