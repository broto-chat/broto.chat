#!/usr/bin/env bun
import { mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { $ } from 'bun'

const raiz = resolve(import.meta.dir, '..')
const saida = resolve(process.argv[2] ?? join(raiz, 'build', 'release'))
const exe = process.platform === 'win32' ? '.exe' : ''
const binario = join(saida, `broto-servidor${exe}`)
const web = join(raiz, 'apps', 'web', 'dist')

const passo = (t: string) => console.log(`\n==> ${t}`)

passo('interface')
await $`bun run --filter '@broto/web' build`.cwd(raiz)

passo('server')
rmSync(saida, { recursive: true, force: true })
mkdirSync(saida, { recursive: true })
await $`bun build --compile --minify ${join(raiz, 'apps', 'server', 'src', 'main.ts')} --outfile ${binario}`.cwd(
  raiz,
)

passo('smoke test (health, MCP bridge and the Seiva name)')
await $`bun ${join(raiz, 'scripts', 'smoke-release.ts')} ${binario} ${web}`.cwd(raiz)

console.log(`\nbinary built and checked: ${binario}\n(nothing was published)`)
