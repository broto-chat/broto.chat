import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateMap } from '../packages/types/src/contract'
import {
  FUNCTION_FOLDER,
  foldersWithRoute,
  functionFolders,
  functionIndex,
  generateFunctionsExpectedIndex,
  generateFunctionsRecordedIndex,
} from './generate-functions'
import { readContract } from './verify'

const ROOT = join(import.meta.dir, '..')
const contract = readContract(ROOT)
const v = validateMap(JSON.parse(readFileSync(join(ROOT, contract.mapa ?? ''), 'utf8')))
const mapIds = v.ok ? v.mapa.funcoes.map((f) => f.id) : []

test('the list of functions is up to date: run bun run funcoes', () => {
  expect(generateFunctionsRecordedIndex()).toBe(generateFunctionsExpectedIndex())
})

test('the list takes only folders with route.tsx, in order, and a hyphenated name becomes camelCase', () => {
  expect(
    foldersWithRoute([
      { nome: 'trabalho', temRota: true },
      { nome: 'novo-agente', temRota: true },
      { nome: 'sem-rota', temRota: false },
    ]),
  ).toEqual(['novo-agente', 'trabalho'])
  expect(functionIndex(['novo-agente'])).toContain('export const FUNCTIONS: AppFunction[] = [novoAgente]')
})

test('each function in the map is served by one folder in funcoes/, and only one', () => {
  const owners = new Map<string, string[]>()
  for (const folder of functionFolders()) {
    const route = readFileSync(join(FUNCTION_FOLDER, folder, 'route.tsx'), 'utf8')
    const block = /ids: \[([^\]]*)\]/.exec(route)?.[1] ?? ''
    for (const [, id] of block.matchAll(/'([^']+)'/g))
      owners.set(id as string, [...(owners.get(id as string) ?? []), folder])
  }
  expect(mapIds.filter((id) => (owners.get(id) ?? []).length !== 1)).toEqual([])
  expect([...owners.keys()].filter((id) => !mapIds.includes(id))).toEqual([])
})
