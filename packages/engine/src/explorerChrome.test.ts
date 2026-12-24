import { describe, expect, test } from 'bun:test'
import { chmodSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { openChrome } from './explorer'

describe('explorer Chrome', () => {
  test('debugging goes over a pipe, with no port another user can reach', async () => {
    const folder = temporaryFolder('broto-fake-chrome-')
    const noted = join(folder, 'args')
    const fake = join(folder, 'chrome')
    writeFileSync(fake, `#!/bin/sh\nprintf '%s\\n' "$@" > '${noted}'\necho 'failed on purpose' >&2\n`)
    chmodSync(fake, 0o755)
    await expect(openChrome(fake, false)).rejects.toThrow('failed on purpose')
    const args = readFileSync(noted, 'utf8').split('\n')
    expect(args).toContain('--remote-debugging-pipe')
    expect(args.filter((a) => /^--remote-debugging-(port|address)/.test(a))).toEqual([])
  })

  test('a missing binary becomes an error without taking the process down', async () => {
    await expect(openChrome(join(temporaryFolder('broto-no-chrome-'), 'none'), false)).rejects.toThrow(
      'Chrome did not open',
    )
  })
})
