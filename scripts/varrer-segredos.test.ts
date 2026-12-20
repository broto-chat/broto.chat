import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { varrerTexto } from './varrer-segredos'

test('acha chave privada e token GitHub sem devolver o valor', () => {
  const t = `a\n-----BEGIN ${'RSA PRIVATE KEY'}-----\nghp${'_'}${'x'.repeat(36)}`
  const a = varrerTexto('f.txt', t)
  expect(a.map((x) => x.linha)).toEqual([2, 3])
  expect(JSON.stringify(a)).not.toContain('xxxx')
})

test('texto comum passa', () => {
  expect(varrerTexto('f.txt', 'const chave = process.env.X\nsk-curto')).toEqual([])
})

test('chave de IA falsa só é tolerada em arquivo de teste', () => {
  const chave = `sk${'-'}ant-${'a'.repeat(40)}`
  expect(varrerTexto('x.test.ts', chave)).toEqual([])
  expect(varrerTexto('x.ts', chave).map((a) => a.regra)).toEqual(['chave de IA'])
  expect(varrerTexto('x.test.ts', `ghp${'_'}${'x'.repeat(36)}`).map((a) => a.regra)).toEqual(['token GitHub'])
})

test('o próprio varredor não casa com os padrões que procura', () => {
  const fonte = readFileSync(join(import.meta.dir, 'varrer-segredos.ts'), 'utf8')
  expect(varrerTexto('scripts/varrer-segredos.ts', fonte)).toEqual([])
})
