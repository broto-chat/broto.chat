import { expect, test } from 'bun:test'
import {
  areasDaPasta,
  indiceDasRotas,
  indiceEsperado,
  indiceEsperadoDaDemo,
  indiceGravado,
  indiceGravadoDaDemo,
} from './generate-routes'

test('the list of route areas is up to date: run bun run rotas', () => {
  expect(indiceGravado()).toBe(indiceEsperado())
})

test('the list of demo server areas is up to date: run bun run rotas', () => {
  expect(indiceGravadoDaDemo()).toBe(indiceEsperadoDaDemo())
})

test('the list takes only the areas, in alphabetical order', () => {
  expect(areasDaPasta(['wiki.ts', 'cofre.ts', 'indice.ts', 'cofre.test.ts', 'Leia.md', 'x.tsx'])).toEqual([
    'cofre',
    'wiki',
  ])
  expect(indiceDasRotas(['cofre', 'wiki'])).toContain(
    'export const AREAS = [cofre, wiki] as const satisfies readonly Area[]',
  )
})

test('a long list comes out one area per line, as the formatter leaves it', () => {
  const areas = Array.from({ length: 12 }, (_, i) => `areaNumero${i}`)
  const indice = indiceDasRotas(areas)
  expect(indice).toContain('export const AREAS = [\n  areaNumero0,\n')
  expect(indice).toContain('  areaNumero11,\n] as const satisfies readonly Area[]\n')
  expect(indice.split('\n').every((l) => l.length <= 110)).toBe(true)
})
