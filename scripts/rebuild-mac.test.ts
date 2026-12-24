import { describe, expect, test } from 'bun:test'
import { chmodSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '../packages/types/src/temporary'

function confere(log: string) {
  const pasta = temporaryFolder('keychain-')
  const falso = join(pasta, 'log')
  writeFileSync(falso, `#!/bin/sh\n${log}\n`)
  chmodSync(falso, 0o755)
  const r = Bun.spawnSync(
    ['bash', join(import.meta.dir, 'rebuild-mac.sh'), '--keychain-since', '2026-01-01 00:00:00'],
    { env: { ...Bun.env, BROTO_LOG: falso, BROTO_APP: '/Applications/broto.chat.app' } },
  )
  return r.exitCode
}

describe.skipIf(process.platform === 'win32')('rebuild-mac.sh keychain check', () => {
  test('passes when nothing asked', () => {
    expect(confere("echo 'Timestamp Ty Process'")).toBe(0)
  })
  test('fails when macOS asked for the app', () => {
    expect(
      confere("echo 'x securityd displaying keychain prompt for /Applications/broto.chat.app(1); ACL'"),
    ).toBe(1)
  })
  test('ignores another app', () => {
    expect(confere("echo 'x securityd displaying keychain prompt for /Applications/other.app(1); ACL'")).toBe(
      0,
    )
  })
  test('fails when the log cannot be read', () => {
    expect(confere('exit 1')).toBe(1)
  })
})
