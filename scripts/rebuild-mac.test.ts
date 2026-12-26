import { describe, expect, test } from 'bun:test'
import { chmodSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '../packages/types/src/temporary'

function check(log: string) {
  const folder = temporaryFolder('keychain-')
  const fake = join(folder, 'log')
  writeFileSync(fake, `#!/bin/sh\n${log}\n`)
  chmodSync(fake, 0o755)
  const r = Bun.spawnSync(
    ['bash', join(import.meta.dir, 'rebuild-mac.sh'), '--keychain-since', '2026-01-01 00:00:00'],
    { env: { ...Bun.env, BROTO_LOG: fake, BROTO_APP: '/Applications/broto.chat.app' } },
  )
  return r.exitCode
}

describe.skipIf(process.platform === 'win32')('rebuild-mac.sh keychain check', () => {
  test('passes when nothing asked', () => {
    expect(check("echo 'Timestamp Ty Process'")).toBe(0)
  })
  test('fails when macOS asked for the app', () => {
    expect(
      check("echo 'x securityd displaying keychain prompt for /Applications/broto.chat.app(1); ACL'"),
    ).toBe(1)
  })
  test('ignores another app', () => {
    expect(check("echo 'x securityd displaying keychain prompt for /Applications/other.app(1); ACL'")).toBe(0)
  })
  test('fails when the log cannot be read', () => {
    expect(check('exit 1')).toBe(1)
  })
})
