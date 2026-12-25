#!/usr/bin/env bun
import { mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { $ } from 'bun'

const root = resolve(import.meta.dir, '..')
const output = resolve(process.argv[2] ?? join(root, 'build', 'release'))
const exe = process.platform === 'win32' ? '.exe' : ''
const binary = join(output, `broto-servidor${exe}`)
const web = join(root, 'apps', 'web', 'dist')

const step = (t: string) => console.log(`\n==> ${t}`)

step('interface')
await $`bun run --filter '@broto/web' build`.cwd(root)

step('server')
rmSync(output, { recursive: true, force: true })
mkdirSync(output, { recursive: true })
await $`bun build --compile --minify ${join(root, 'apps', 'server', 'src', 'main.ts')} --outfile ${binary}`.cwd(
  root,
)

step('smoke test (health, MCP bridge and the Seiva name)')
await $`bun ${join(root, 'scripts', 'smoke-release.ts')} ${binary} ${web}`.cwd(root)

console.log(`\nbinary built and checked: ${binary}\n(nothing was published)`)
