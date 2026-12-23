import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { varrerTexto } from './varrer-segredos'

test('finds a private key and a GitHub token without returning the value', () => {
  const t = `a\n-----BEGIN ${'RSA PRIVATE KEY'}-----\nghp${'_'}${'x'.repeat(36)}`
  const a = varrerTexto('f.txt', t)
  expect(a.map((x) => x.linha)).toEqual([2, 3])
  expect(JSON.stringify(a)).not.toContain('xxxx')
})

test('plain text passes', () => {
  expect(varrerTexto('f.txt', 'const chave = process.env.X\nsk-curto')).toEqual([])
})

test('a fake AI key is only tolerated in a test file', () => {
  const chave = `sk${'-'}ant-${'a'.repeat(40)}`
  expect(varrerTexto('x.test.ts', chave)).toEqual([])
  expect(varrerTexto('x.ts', chave).map((a) => a.regra)).toEqual(['AI key'])
  expect(varrerTexto('x.test.ts', `ghp${'_'}${'x'.repeat(36)}`).map((a) => a.regra)).toEqual(['GitHub token'])
})

test('the scanner itself does not match the patterns it looks for', () => {
  const fonte = readFileSync(join(import.meta.dir, 'varrer-segredos.ts'), 'utf8')
  expect(varrerTexto('scripts/varrer-segredos.ts', fonte)).toEqual([])
})
