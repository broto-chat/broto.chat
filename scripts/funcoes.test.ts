import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateMap } from '../packages/types/src/contract'
import {
  arquivoDaRota,
  indiceDasFuncoes,
  indiceEsperado,
  indiceGravado,
  PASTA_DAS_FUNCOES,
  pastasComRota,
  pastasDasFuncoes,
} from './gera-funcoes'
import { leContrato } from './verificar'

const RAIZ = join(import.meta.dir, '..')
const contrato = leContrato(RAIZ)
const v = validateMap(JSON.parse(readFileSync(join(RAIZ, contrato.mapa ?? ''), 'utf8')))
const idsDoMapa = v.ok ? v.mapa.funcoes.map((f) => f.id) : []

test('the list of functions is up to date: run bun run funcoes', () => {
  expect(indiceGravado()).toBe(indiceEsperado())
})

test('the list takes only folders with rota.tsx, in order, and a hyphenated name becomes camelCase', () => {
  expect(
    pastasComRota([
      { nome: 'trabalho', temRota: true },
      { nome: 'novo-agente', temRota: true },
      { nome: 'sem-rota', temRota: false },
    ]),
  ).toEqual(['novo-agente', 'trabalho'])
  expect(indiceDasFuncoes(['novo-agente'])).toContain('export const FUNCOES: Funcao[] = [novoAgente]')
})

test('each function in the map is served by one folder in funcoes/, and only one', () => {
  const donos = new Map<string, string[]>()
  for (const pasta of pastasDasFuncoes()) {
    const rota = readFileSync(join(PASTA_DAS_FUNCOES, pasta, `${arquivoDaRota(pasta)}.tsx`), 'utf8')
    const bloco = /ids: \[([^\]]*)\]/.exec(rota)?.[1] ?? ''
    for (const [, id] of bloco.matchAll(/'([^']+)'/g))
      donos.set(id as string, [...(donos.get(id as string) ?? []), pasta])
  }
  expect(idsDoMapa.filter((id) => (donos.get(id) ?? []).length !== 1)).toEqual([])
  expect([...donos.keys()].filter((id) => !idsDoMapa.includes(id))).toEqual([])
})
