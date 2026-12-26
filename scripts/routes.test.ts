import { expect, test } from 'bun:test'
import {
  demoExpectedIndex,
  demoRecordedIndex,
  folderAreas,
  generateRoutesExpectedIndex,
  generateRoutesRecordedIndex,
  routeIndex,
} from './generate-routes'

test('the list of route areas is up to date: run bun run rotas', () => {
  expect(generateRoutesRecordedIndex()).toBe(generateRoutesExpectedIndex())
})

test('the list of demo server areas is up to date: run bun run rotas', () => {
  expect(demoRecordedIndex()).toBe(demoExpectedIndex())
})

test('the list takes only the areas, in alphabetical order', () => {
  expect(folderAreas(['wiki.ts', 'cofre.ts', 'indice.ts', 'cofre.test.ts', 'Leia.md', 'x.tsx'])).toEqual([
    'cofre',
    'wiki',
  ])
  expect(routeIndex(['cofre', 'wiki'])).toContain(
    'export const AREAS = [cofre, wiki] as const satisfies readonly Area[]',
  )
})

test('a long list comes out one area per line, as the formatter leaves it', () => {
  const areas = Array.from({ length: 12 }, (_, i) => `areaNumero${i}`)
  const index = routeIndex(areas)
  expect(index).toContain('export const AREAS = [\n  areaNumero0,\n')
  expect(index).toContain('  areaNumero11,\n] as const satisfies readonly Area[]\n')
  expect(index.split('\n').every((l) => l.length <= 110)).toBe(true)
})
