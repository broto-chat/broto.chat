#!/usr/bin/env bun
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BROTO_COLORS, BROTO_EXPRESSIONS, BROTO_HATS } from '../packages/types/src/appearance'
import { mapGestures } from '../packages/types/src/livingBroto'
import { NOTCH_AGENT_COLORS } from '../packages/types/src/notch'
import { difMotor } from './traz-mascote'

export interface IdsMascote {
  cores: string[]
  chapeus: string[]
  expressoes: string[]
  gestos: string[]
}

export function lerIdsMascote(pasta: string): IdsMascote {
  const tokens = JSON.parse(readFileSync(join(pasta, 'public/broto/tokens.json'), 'utf8')) as {
    cores: { id: string }[]
    expressoes: { id: string }[]
  }
  const acess = readFileSync(join(pasta, 'src/motor/acessorios.ts'), 'utf8')
  const lista = (re: RegExp) =>
    [...(re.exec(acess)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1] as string)
  const reacoes = readFileSync(join(pasta, 'src/motor/reacoes.ts'), 'utf8')
  const catalogo = reacoes.slice(reacoes.indexOf('export const REACOES'))
  return {
    cores: tokens.cores.map((c) => c.id),
    expressoes: tokens.expressoes.map((e) => e.id),
    chapeus: lista(/type AccessoryId =([^\n]+)/),
    gestos: [...catalogo.matchAll(/^ {4}id: '([^']+)'/gm)].map((m) => m[1] as string),
  }
}

const dif = (nome: string, app: readonly string[], mascote: readonly string[]): string[] => {
  const falta = mascote.filter((x) => !app.includes(x))
  const sobra = app.filter((x) => !mascote.includes(x))
  return [
    ...(falta.length ? [`${nome}: missing in the app: ${falta.join(', ')}`] : []),
    ...(sobra.length ? [`${nome}: in the app and not in the mascot: ${sobra.join(', ')}`] : []),
  ]
}

function difSubconjunto(nome: string, app: readonly string[], mascote: readonly string[]): string[] {
  const sobra = app.filter((x) => !mascote.includes(x))
  return sobra.length ? [`${nome}: in the app and not in the mascot: ${sobra.join(', ')}`] : []
}

export function comparaIds(m: IdsMascote): string[] {
  return [
    ...dif('colors (BROTO_COLORS)', BROTO_COLORS, m.cores),
    ...dif('notch colors (NOTCH_AGENT_COLORS)', NOTCH_AGENT_COLORS, m.cores),
    ...difSubconjunto('hats (BROTO_HATS)', BROTO_HATS, m.chapeus),
    ...dif('expressions (BROTO_EXPRESSIONS)', BROTO_EXPRESSIONS, m.expressoes),
    ...difSubconjunto('living Broto gestures (LIVING_GESTURES)', mapGestures(), m.gestos),
  ]
}

const sha = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex')

function pastaDoMascote(arg?: string): string {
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
  const semBuild = process.argv.includes('--sem-build')
  const pasta = pastaDoMascote(args[0])
  const erros = comparaIds(lerIdsMascote(pasta))
  for (const d of difMotor(pasta)) erros.push(`phone engine: ${d} (run bun scripts/traz-mascote.ts ${pasta})`)
  if (!semBuild) {
    const sh = (cmd: string[]) =>
      Bun.spawnSync(cmd, { cwd: pasta, stdout: 'inherit', stderr: 'inherit' }).exitCode
    if (!existsSync(join(pasta, 'node_modules')) && sh(['pnpm', 'install', '--frozen-lockfile']) !== 0)
      throw new Error('pnpm install failed in the mascot')
    if (sh(['pnpm', 'exec', 'vite', 'build', '-c', 'vite.embed.config.ts']) !== 0)
      throw new Error('mascot build failed')
    const gerado = join(pasta, 'dist/broto/broto-pet.js')
    if (sha(gerado) !== sha('apps/web/public/broto-pet.js'))
      erros.push('broto-pet.js outdated: copy dist/broto/broto-pet.js from the mascot to apps/web/public/')
  }
  if (erros.length) {
    console.error(`Mascot out of sync:\n- ${erros.join('\n- ')}`)
    process.exit(1)
  }
  console.log('Mascot in sync: ids, broto-pet.js and engine match the mascot repository.')
}
