import { afterEach, expect, test } from 'bun:test'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { writeError } from './errorLog'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})
const raiz = () => {
  const r = temporaryFolder('broto-erros-')
  pastas.push(r)
  return r
}
const linhas = (r: string) =>
  readFileSync(join(r, 'erros.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l))

test('each error becomes a JSON line, without secrets', () => {
  const r = raiz()
  const token = `brt_${'Aa1'.repeat(10)}`
  writeError(r, 'exception', new Error(`falhou com ${token}`))
  writeError(r, 'rejection', 'recusada')
  const l = linhas(r)
  expect(l).toHaveLength(2)
  expect(l[0]).toMatchObject({ nivel: 'error', origem: 'maquina', onde: 'exception' })
  expect(l[0].ts).toBeString()
  expect(l[0].erro).toContain('falhou com')
  expect(JSON.stringify(l)).not.toContain(token)
  expect(l[1].erro).toBe('recusada')
})

test('keeps only the most recent', () => {
  const r = raiz()
  for (let i = 0; i < 12; i++) writeError(r, 'exception', `e${i}`, 5)
  expect(linhas(r).map((x) => x.erro)).toEqual(['e7', 'e8', 'e9', 'e10', 'e11'])
})

test('a folder that cannot be written brings nothing down', () => {
  expect(() => writeError('/caminho/que/nao/existe/mesmo', 'exception', 'x')).not.toThrow()
})
