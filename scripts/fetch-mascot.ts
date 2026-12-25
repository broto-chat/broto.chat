#!/usr/bin/env bun
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export const DESTINATION = join(import.meta.dir, '..', 'packages/mascot/src/engine')

export function engineFiles(folder: string): string[] {
  return readdirSync(join(folder, 'src/motor'))
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    .sort()
}

export function difEngine(folder: string, destination = DESTINATION): string[] {
  const ofMascot = engineFiles(folder)
  const fromHere = existsSync(destination)
    ? readdirSync(destination)
        .filter((f) => f.endsWith('.ts'))
        .sort()
    : []
  const dif: string[] = []
  for (const f of ofMascot) {
    if (!fromHere.includes(f)) dif.push(`falta ${f}`)
    else if (
      readFileSync(join(folder, 'src/motor', f), 'utf8') !== readFileSync(join(destination, f), 'utf8')
    )
      dif.push(`mudou ${f}`)
  }
  for (const f of fromHere) if (!ofMascot.includes(f)) dif.push(`sobra ${f}`)
  return dif
}

if (import.meta.main) {
  const folder = process.argv[2] ?? process.env.MASCOT_DIR
  if (!folder || !existsSync(join(folder, 'src/motor'))) {
    process.stderr.write('Give the mascot folder: bun scripts/fetch-mascot.ts ../broto-chat-mascot\n')
    process.exit(1)
  }
  rmSync(DESTINATION, { recursive: true, force: true })
  mkdirSync(DESTINATION, { recursive: true })
  for (const f of engineFiles(folder)) copyFileSync(join(folder, 'src/motor', f), join(DESTINATION, f))
  process.stdout.write(`Engine brought in: ${engineFiles(folder).length} files.\n`)
}
