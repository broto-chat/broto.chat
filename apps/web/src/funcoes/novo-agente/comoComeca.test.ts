import { expect, test } from 'bun:test'
import { GRUPOS_FERRAMENTAS } from '@broto/tipos'
import { comoComeca } from './comoComeca'

test('default: no terminal and with the vault key names', () => {
  const c = comoComeca(GRUPOS_FERRAMENTAS)
  expect(c.jaPode).toContain('Sees the names of the vault keys, never the values')
  expect(c.jaPode.some((x) => x.includes('terminal'))).toBe(false)
  expect(c.aindaNao).toEqual(['Your apps and accounts', 'Terminal', 'Use the vault keys'])
})

test('Dev and QA show the terminal in "You can already"', () => {
  const c = comoComeca(GRUPOS_FERRAMENTAS, { comandos: 'escrever' })
  expect(c.jaPode).toContain('Uses the terminal in its folder')
  expect(c.aindaNao).not.toContain('Terminal')
})

test('imported agent follows the file', () => {
  const c = comoComeca(GRUPOS_FERRAMENTAS, { cofre: 'escrever', web: 'nenhum' })
  expect(c.jaPode).toContain('Uses the vault keys without seeing the values')
  expect(c.jaPode.some((x) => x.includes('web'))).toBe(false)
  expect(c.aindaNao).not.toContain('Use the vault keys')
})

test('management only appears when access exists', () => {
  expect(comoComeca(GRUPOS_FERRAMENTAS).jaPode.some((x) => x.includes('agents'))).toBe(false)
})
