import { expect, test } from 'bun:test'
import { chmodSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { temporaryFolder } from '@broto/tipos/temporary'
import { codexBin, installedCodex, installedCodexBin } from './codex'

test('without codex on PATH, the copy installed in the data folder is used', () => {
  const data = temporaryFolder('broto-codex-bin-')
  try {
    const o = { CODEX_BIN: 'codex', DATA_DIR: data }
    if (Bun.which('codex')) return
    expect(codexBin(o)).toBe('codex')
    expect(installedCodex(o)).toBe(false)
    const bin = installedCodexBin(data)
    mkdirSync(dirname(bin), { recursive: true })
    writeFileSync(bin, '#!/bin/sh\n')
    chmodSync(bin, 0o755)
    expect(codexBin(o)).toBe(bin)
    expect(installedCodex(o)).toBe(true)
  } finally {
    rmSync(data, { recursive: true, force: true })
  }
})

test('CODEX_BIN chosen by hand always wins', () => {
  expect(codexBin({ CODEX_BIN: '/opt/codex', DATA_DIR: '/x' })).toBe('/opt/codex')
})
