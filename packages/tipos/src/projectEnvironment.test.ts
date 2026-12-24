import { afterAll, describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  environmentPath,
  environmentProblems,
  environmentScript,
  environmentWithPath,
} from './projectEnvironment'
import { temporaryFolder } from './temporary'

const folder = temporaryFolder('broto-ambiente-')
afterAll(() => rmSync(folder, { recursive: true, force: true }))

const only = process.platform === 'darwin' ? 'darwin' : 'linux'
const file = process.arch === 'arm64' ? 'arm64' : 'x64'

function fakeNode(dir: string, version: string) {
  mkdirSync(join(dir, 'bin'), { recursive: true })
  const node = join(dir, 'bin', 'node')
  writeFileSync(node, `#!/bin/sh\necho ${version}\n`)
  chmodSync(node, 0o755)
}

const run = (script: string, path: string) => {
  const p = Bun.spawnSync(['sh', '-c', script], {
    cwd: folder,
    env: { PATH: `${path}:/usr/bin:/bin`, HOME: folder, BROTO_CACHE: join(folder, 'cache') },
    stdout: 'pipe',
    stderr: 'pipe',
  })
  return { codigo: p.exitCode, saida: `${p.stdout}${p.stderr}` }
}

describe('project environment', () => {
  test('the contract checks the Node version and the steps', () => {
    expect(environmentProblems({ node: '22' })).toEqual([])
    expect(
      environmentProblems({ node: '22.11.0', preparar: [{ nome: 'jq', confere: 'jq -V', instala: 'x' }] }),
    ).toEqual([])
    expect(environmentProblems({ node: 'lts' })[0]).toContain('ambiente.node')
    expect(environmentProblems({ node: '22; rm -rf /' })[0]).toContain('ambiente.node')
    expect(environmentProblems({ preparar: [{ nome: 'meu jq', confere: '', instala: '' }] })).toHaveLength(3)
    expect(environmentProblems([])[0]).toContain('object')
  })

  test('with the right Node on the PATH, it changes nothing', () => {
    const system = join(folder, 'sistema')
    fakeNode(system, 'v22.3.0')
    const r = run(environmentScript({ node: '22' }), join(system, 'bin'))
    expect(r.codigo).toBe(0)
    expect(environmentPath(r.saida)).toEqual([])
  })

  test('with another version, it uses the cached one and returns the PATH', () => {
    const system = join(folder, 'velho')
    fakeNode(system, 'v20.19.2')
    const inCache = join(folder, 'cache', 'node', `node-v22.11.0-${only}-${file}`)
    fakeNode(inCache, 'v22.11.0')
    const r = run(environmentScript({ node: '22.11' }), join(system, 'bin'))
    expect(r.codigo).toBe(0)
    expect(environmentPath(r.saida)).toEqual([join(inCache, 'bin')])
    expect(r.saida).toContain('Node v22.11.0')
  })

  test('a ready step does not run; what is missing installs and checks again; an install that fails stops', () => {
    const step = { nome: 'marca', confere: 'test -f marca.txt', instala: 'touch marca.txt' }
    const r = run(environmentScript({ preparar: [step] }), '')
    expect(r.codigo).toBe(0)
    expect(r.saida).toContain('preparing marca')
    expect(existsSync(join(folder, 'marca.txt'))).toBe(true)
    expect(run(environmentScript({ preparar: [step] }), '').saida).not.toContain('preparando')
    const broken = run(
      environmentScript({ preparar: [{ nome: 'nada', confere: 'false', instala: 'true' }] }),
      '',
    )
    expect(broken.codigo).toBe(5)
    expect(broken.saida).toContain('the confere of nada still fails')
  })

  test('the PATH goes before the command, quoted', () => {
    expect(environmentWithPath('bun test', [])).toBe('bun test')
    expect(environmentWithPath('bun test', ['/a b/bin'])).toBe(`export PATH='/a b/bin':"$PATH" && bun test`)
  })
})
