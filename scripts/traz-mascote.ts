#!/usr/bin/env bun
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export const DESTINO = join(import.meta.dir, '..', 'packages/mascote/src/engine')

export function arquivosDoMotor(pasta: string): string[] {
  return readdirSync(join(pasta, 'src/motor'))
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    .sort()
}

export function difMotor(pasta: string, destino = DESTINO): string[] {
  const doMascote = arquivosDoMotor(pasta)
  const daqui = existsSync(destino)
    ? readdirSync(destino)
        .filter((f) => f.endsWith('.ts'))
        .sort()
    : []
  const dif: string[] = []
  for (const f of doMascote) {
    if (!daqui.includes(f)) dif.push(`falta ${f}`)
    else if (readFileSync(join(pasta, 'src/motor', f), 'utf8') !== readFileSync(join(destino, f), 'utf8'))
      dif.push(`mudou ${f}`)
  }
  for (const f of daqui) if (!doMascote.includes(f)) dif.push(`sobra ${f}`)
  return dif
}

if (import.meta.main) {
  const pasta = process.argv[2] ?? process.env.MASCOT_DIR
  if (!pasta || !existsSync(join(pasta, 'src/motor'))) {
    process.stderr.write('Give the mascot folder: bun scripts/traz-mascote.ts ../broto-chat-mascot\n')
    process.exit(1)
  }
  rmSync(DESTINO, { recursive: true, force: true })
  mkdirSync(DESTINO, { recursive: true })
  for (const f of arquivosDoMotor(pasta)) copyFileSync(join(pasta, 'src/motor', f), join(DESTINO, f))
  process.stdout.write(`Engine brought in: ${arquivosDoMotor(pasta).length} files.\n`)
}
