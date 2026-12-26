import { expect, test } from 'bun:test'
import { chmodSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { temporaryFolder } from '../packages/types/src/temporary'

// the copy script lives inside instalar.sh (the installer runs via curl | sh); here it is
// extracted and actually run with a fake "server" that only creates the file.
const installer = readFileSync(new URL('../instalar.sh', import.meta.url), 'utf8')
const script = installer.split("<<'COPIA_SH'\n")[1]?.split('\nCOPIA_SH\n')[0] ?? ''

function prepare() {
  const root = temporaryFolder('broto-copia-')
  const bin = join(root, 'broto-servidor')
  writeFileSync(bin, '#!/bin/sh\n[ "$1" = copia ] && echo "database of $(date +%s%N)" > "$2"\n')
  chmodSync(bin, 0o755)
  const sh = join(root, 'broto-copia')
  writeFileSync(sh, script)
  chmodSync(sh, 0o755)
  return { raiz: root, bin, sh, dados: join(root, 'dados') }
}

const exec = (p: ReturnType<typeof prepare>, extra: Record<string, string> = {}) =>
  Bun.spawnSync(['sh', p.sh], {
    env: { PATH: process.env.PATH ?? '', DATA_DIR: p.dados, BROTO_BIN: p.bin, ...extra },
  })

test('the installer installs the script, the service and the nightly timer', () => {
  expect(script).toContain('"$BIN" copia')
  expect(installer).toContain('broto-chat-copia.timer')
  expect(installer).toContain('OnCalendar=*-*-* 03:30:00')
  expect(installer).toContain('enable --now broto-chat-copia.timer')
  expect(
    Bun.spawnSync(['sh', '-n', fileURLToPath(new URL('../instalar.sh', import.meta.url))]).exitCode,
  ).toBe(0)
})

test('keeps only the 14 newest copies', () => {
  const p = prepare()
  const folder = join(p.dados, 'copias')
  Bun.spawnSync(['mkdir', '-p', folder])
  for (let d = 1; d <= 20; d++)
    writeFileSync(join(folder, `broto-2026-11-${String(d).padStart(2, '0')}_03-30-00.db`), 'x')
  const r = exec(p)
  expect(r.exitCode).toBe(0)
  const ficaram = readdirSync(folder).filter((n) => n.endsWith('.db'))
  expect(ficaram.length).toBe(14)
  expect(ficaram).not.toContain('broto-2026-11-01_03-30-00.db')
  expect(ficaram).toContain('broto-2026-11-20_03-30-00.db')
  expect(readdirSync(folder).some((n) => n.endsWith('.parcial'))).toBe(false)
})

test('the offsite upload goes encrypted and comes back with the password', () => {
  const p = prepare()
  const outside = join(p.raiz, 'fora')
  const password = join(p.raiz, 'senha')
  writeFileSync(password, 'uma-senha-longa-so-de-teste\n', { mode: 0o600 })
  const r = exec(p, { COPIA_FORA_PASTA: outside, COPIA_FORA_SENHA_ARQUIVO: password })
  expect(r.exitCode).toBe(0)
  const enc = readdirSync(outside)
  expect(enc.length).toBe(1)
  const cifrada = readFileSync(join(outside, enc[0] as string))
  expect(cifrada.toString('latin1')).not.toContain('database of')
  const original = readdirSync(join(p.dados, 'copias')).find((n) => n.endsWith('.db')) as string
  const rollback = join(p.raiz, 'volta.db')
  const d = Bun.spawnSync([
    'openssl',
    'enc',
    '-d',
    '-aes-256-cbc',
    '-pbkdf2',
    '-iter',
    '600000',
    '-in',
    join(outside, enc[0] as string),
    '-out',
    rollback,
    '-pass',
    `file:${password}`,
  ])
  expect(d.exitCode).toBe(0)
  expect(readFileSync(rollback, 'utf8')).toBe(readFileSync(join(p.dados, 'copias', original), 'utf8'))
}, 60_000)

test('without the password nothing is sent offsite (never unencrypted)', () => {
  const p = prepare()
  const outside = join(p.raiz, 'fora')
  const r = exec(p, { COPIA_FORA_PASTA: outside })
  expect(r.exitCode).not.toBe(0)
  expect(existsSync(outside)).toBe(false)
})

test('broto-servidor copia without the database exits with an error and creates nothing', () => {
  const data = temporaryFolder('broto-copia-sem-banco-')
  const destination = join(data, 'copia.db')
  const main = fileURLToPath(new URL('../apps/server/src/main.ts', import.meta.url))
  const r = Bun.spawnSync(['bun', main, 'copia', destination], {
    env: { PATH: process.env.PATH ?? '', HOME: data, DATA_DIR: data },
  })
  expect(r.exitCode).not.toBe(0)
  expect(existsSync(join(data, 'broto.db'))).toBe(false)
  expect(existsSync(destination)).toBe(false)
}, 30_000)

test('the copy service does not receive the server environment (BROTO_SECRET)', () => {
  const unit = installer.split('broto-chat-copia.service')[1]?.split('\nEOF\n')[0] ?? ''
  expect(unit).toContain('Environment=DATA_DIR=$DADOS')
  expect(unit).not.toContain('EnvironmentFile=$AMBIENTE')
  expect(unit).toContain('ProtectHome=true')
  expect(unit).toContain('PrivateTmp=true')
})

test('if the copy fails, no .parcial file is left', () => {
  const p = prepare()
  writeFileSync(p.bin, '#!/bin/sh\necho "half done" > "$2"\nexit 1\n')
  const r = exec(p)
  expect(r.exitCode).not.toBe(0)
  expect(readdirSync(join(p.dados, 'copias'))).toEqual([])
})
