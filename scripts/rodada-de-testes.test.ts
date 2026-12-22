import { expect, test } from 'bun:test'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pastaTemporaria } from '../packages/tipos/src/temporaria'
import { abreRodada, PREFIXO_DA_RODADA, rodadasMortas } from './rodada-de-testes'

test('a test temporary folder is born inside the run folder', () => {
  const pasta = pastaTemporaria('broto-rodada-')
  expect(pasta.startsWith(tmpdir())).toBe(true)
  expect(tmpdir()).toContain(PREFIXO_DA_RODADA)
})

test('only the run of a dead process is deleted', () => {
  const nomes = [`${PREFIXO_DA_RODADA}10-abc`, `${PREFIXO_DA_RODADA}20-def`, 'broto-outra-30-x', 'instalar-1']
  expect(rodadasMortas(nomes, (pid) => pid === 20)).toEqual([`${PREFIXO_DA_RODADA}10-abc`])
})

test('the run points the temp dir to its folder and deletes everything on close', () => {
  const base = pastaTemporaria('broto-base-')
  mkdirSync(join(base, `${PREFIXO_DA_RODADA}999999-velha`))
  const antes = tmpdir()
  const { pasta, fecha } = abreRodada(base, () => false)
  expect(readdirSync(base)).toEqual([pasta.slice(base.length + 1)])
  expect(tmpdir()).toBe(pasta)
  pastaTemporaria('broto-dentro-')
  fecha()
  expect(tmpdir()).toBe(antes)
  expect(existsSync(pasta)).toBe(false)
  expect(readdirSync(base)).toEqual([])
})
