#!/usr/bin/env bun
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BROTO_COLORS, BROTO_EXPRESSIONS, BROTO_HATS } from '../packages/types/src/appearance'
import { NOTCH_AGENT_COLORS } from '../packages/types/src/notch'
import { difEngine } from './fetch-mascot'

export interface IdsMascot {
  cores: string[]
  chapeus: string[]
  expressoes: string[]
}

export function readIdsMascot(folder: string): IdsMascot {
  const tokens = JSON.parse(readFileSync(join(folder, 'public/broto/tokens.json'), 'utf8')) as {
    cores: { id: string }[]
    expressoes: { id: string }[]
  }
  const acess = readFileSync(join(folder, 'src/motor/acessorios.ts'), 'utf8')
  const list = (re: RegExp) =>
    [...(re.exec(acess)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1] as string)
  return {
    cores: tokens.cores.map((c) => c.id),
    expressoes: tokens.expressoes.map((e) => e.id),
    chapeus: list(/type AccessoryId =([^\n]+)/),
  }
}

const dif = (name: string, app: readonly string[], mascot: readonly string[]): string[] => {
  const miss = mascot.filter((x) => !app.includes(x))
  const leftover = app.filter((x) => !mascot.includes(x))
  return [
    ...(miss.length ? [`${name}: missing in the app: ${miss.join(', ')}`] : []),
    ...(leftover.length ? [`${name}: in the app and not in the mascot: ${leftover.join(', ')}`] : []),
  ]
}

function difSubconjunto(name: string, app: readonly string[], mascot: readonly string[]): string[] {
  const leftover = app.filter((x) => !mascot.includes(x))
  return leftover.length ? [`${name}: in the app and not in the mascot: ${leftover.join(', ')}`] : []
}

export function compareIds(m: IdsMascot): string[] {
  return [
    ...dif('colors (BROTO_COLORS)', BROTO_COLORS, m.cores),
    ...dif('notch colors (NOTCH_AGENT_COLORS)', NOTCH_AGENT_COLORS, m.cores),
    ...difSubconjunto('hats (BROTO_HATS)', BROTO_HATS, m.chapeus),
    ...dif('expressions (BROTO_EXPRESSIONS)', BROTO_EXPRESSIONS, m.expressoes),
  ]
}

const sha = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex')

function mascotFolder(arg?: string): string {
  const dada = arg ?? process.env.MASCOT_DIR
  if (dada) return dada
  const tmp = mkdtempSync(join(tmpdir(), 'mascot-'))
  const r = Bun.spawnSync([
    'git',
    'clone',
    '--depth',
    '1',
    'https://github.com/enrick-dev/broto-chat-mascot',
    tmp,
  ])
  if (r.exitCode !== 0) throw new Error('could not clone the mascot (no network?)')
  return tmp
}

if (import.meta.main) {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  const withoutBuild = process.argv.includes('--sem-build')
  const folder = mascotFolder(args[0])
  const errors = compareIds(readIdsMascot(folder))
  for (const d of difEngine(folder))
    errors.push(`phone engine: ${d} (run bun scripts/fetch-mascot.ts ${folder})`)
  if (!withoutBuild) {
    const sh = (cmd: string[]) =>
      Bun.spawnSync(cmd, { cwd: folder, stdout: 'inherit', stderr: 'inherit' }).exitCode
    if (!existsSync(join(folder, 'node_modules')) && sh(['pnpm', 'install', '--frozen-lockfile']) !== 0)
      throw new Error('pnpm install failed in the mascot')
    if (sh(['pnpm', 'exec', 'vite', 'build', '-c', 'vite.embed.config.ts']) !== 0)
      throw new Error('mascot build failed')
    const gerado = join(folder, 'dist/broto/broto-pet.js')
    if (sha(gerado) !== sha('apps/web/public/broto-pet.js'))
      errors.push('broto-pet.js outdated: copy dist/broto/broto-pet.js from the mascot to apps/web/public/')
  }
  if (errors.length) {
    console.error(`Mascot out of sync:\n- ${errors.join('\n- ')}`)
    process.exit(1)
  }
  console.log('Mascot in sync: ids, broto-pet.js and engine match the mascot repository.')
}
