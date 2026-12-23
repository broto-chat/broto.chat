import { expect, test } from 'bun:test'
import { chmodSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { binDoCodex, binDoCodexInstalado, codexInstalado } from './codex'

test('without codex on PATH, the copy installed in the data folder is used', () => {
  const dados = pastaTemporaria('broto-codex-bin-')
  try {
    const o = { CODEX_BIN: 'codex', DATA_DIR: dados }
    if (Bun.which('codex')) return
    expect(binDoCodex(o)).toBe('codex')
    expect(codexInstalado(o)).toBe(false)
    const bin = binDoCodexInstalado(dados)
    mkdirSync(dirname(bin), { recursive: true })
    writeFileSync(bin, '#!/bin/sh\n')
    chmodSync(bin, 0o755)
    expect(binDoCodex(o)).toBe(bin)
    expect(codexInstalado(o)).toBe(true)
  } finally {
    rmSync(dados, { recursive: true, force: true })
  }
})

test('CODEX_BIN chosen by hand always wins', () => {
  expect(binDoCodex({ CODEX_BIN: '/opt/codex', DATA_DIR: '/x' })).toBe('/opt/codex')
})
