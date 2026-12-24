import { afterAll, describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { comPathDoAmbiente, pathDoAmbiente, problemasNoAmbiente, scriptDoAmbiente } from './ambienteDoProjeto'
import { pastaTemporaria } from './temporaria'

const pasta = pastaTemporaria('broto-ambiente-')
afterAll(() => rmSync(pasta, { recursive: true, force: true }))

const so = process.platform === 'darwin' ? 'darwin' : 'linux'
const arq = process.arch === 'arm64' ? 'arm64' : 'x64'

function nodeFalso(dir: string, versao: string) {
  mkdirSync(join(dir, 'bin'), { recursive: true })
  const node = join(dir, 'bin', 'node')
  writeFileSync(node, `#!/bin/sh\necho ${versao}\n`)
  chmodSync(node, 0o755)
}

const roda = (script: string, path: string) => {
  const p = Bun.spawnSync(['sh', '-c', script], {
    cwd: pasta,
    env: { PATH: `${path}:/usr/bin:/bin`, HOME: pasta, BROTO_CACHE: join(pasta, 'cache') },
    stdout: 'pipe',
    stderr: 'pipe',
  })
  return { codigo: p.exitCode, saida: `${p.stdout}${p.stderr}` }
}

describe('project environment', () => {
  test('the contract checks the Node version and the steps', () => {
    expect(problemasNoAmbiente({ node: '22' })).toEqual([])
    expect(
      problemasNoAmbiente({ node: '22.11.0', preparar: [{ nome: 'jq', confere: 'jq -V', instala: 'x' }] }),
    ).toEqual([])
    expect(problemasNoAmbiente({ node: 'lts' })[0]).toContain('ambiente.node')
    expect(problemasNoAmbiente({ node: '22; rm -rf /' })[0]).toContain('ambiente.node')
    expect(problemasNoAmbiente({ preparar: [{ nome: 'meu jq', confere: '', instala: '' }] })).toHaveLength(3)
    expect(problemasNoAmbiente([])[0]).toContain('object')
  })

  test('with the right Node on the PATH, it changes nothing', () => {
    const sistema = join(pasta, 'sistema')
    nodeFalso(sistema, 'v22.3.0')
    const r = roda(scriptDoAmbiente({ node: '22' }), join(sistema, 'bin'))
    expect(r.codigo).toBe(0)
    expect(pathDoAmbiente(r.saida)).toEqual([])
  })

  test('with another version, it uses the cached one and returns the PATH', () => {
    const sistema = join(pasta, 'velho')
    nodeFalso(sistema, 'v20.19.2')
    const noCache = join(pasta, 'cache', 'node', `node-v22.11.0-${so}-${arq}`)
    nodeFalso(noCache, 'v22.11.0')
    const r = roda(scriptDoAmbiente({ node: '22.11' }), join(sistema, 'bin'))
    expect(r.codigo).toBe(0)
    expect(pathDoAmbiente(r.saida)).toEqual([join(noCache, 'bin')])
    expect(r.saida).toContain('Node v22.11.0')
  })

  test('a ready step does not run; what is missing installs and checks again; an install that fails stops', () => {
    const passo = { nome: 'marca', confere: 'test -f marca.txt', instala: 'touch marca.txt' }
    const r = roda(scriptDoAmbiente({ preparar: [passo] }), '')
    expect(r.codigo).toBe(0)
    expect(r.saida).toContain('preparing marca')
    expect(existsSync(join(pasta, 'marca.txt'))).toBe(true)
    expect(roda(scriptDoAmbiente({ preparar: [passo] }), '').saida).not.toContain('preparando')
    const quebrado = roda(
      scriptDoAmbiente({ preparar: [{ nome: 'nada', confere: 'false', instala: 'true' }] }),
      '',
    )
    expect(quebrado.codigo).toBe(5)
    expect(quebrado.saida).toContain('the confere of nada still fails')
  })

  test('the PATH goes before the command, quoted', () => {
    expect(comPathDoAmbiente('bun test', [])).toBe('bun test')
    expect(comPathDoAmbiente('bun test', ['/a b/bin'])).toBe(`export PATH='/a b/bin':"$PATH" && bun test`)
  })
})
