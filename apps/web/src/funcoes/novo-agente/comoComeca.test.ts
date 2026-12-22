import { expect, test } from 'bun:test'
import { GRUPOS_FERRAMENTAS } from '@broto/tipos'
import { comoComeca } from './comoComeca'

test('padrão: sem terminal e com os nomes das chaves do cofre', () => {
  const c = comoComeca(GRUPOS_FERRAMENTAS)
  expect(c.jaPode).toContain('Sees the names of the vault keys, never the values')
  expect(c.jaPode.some((x) => x.includes('terminal'))).toBe(false)
  expect(c.aindaNao).toEqual(['Your apps and accounts', 'Terminal', 'Use the vault keys'])
})

test('Dev e QA mostram o terminal em "Já pode"', () => {
  const c = comoComeca(GRUPOS_FERRAMENTAS, { comandos: 'escrever' })
  expect(c.jaPode).toContain('Uses the terminal in its folder')
  expect(c.aindaNao).not.toContain('Terminal')
})

test('agente importado segue o arquivo', () => {
  const c = comoComeca(GRUPOS_FERRAMENTAS, { cofre: 'escrever', web: 'nenhum' })
  expect(c.jaPode).toContain('Uses the vault keys without seeing the values')
  expect(c.jaPode.some((x) => x.includes('web'))).toBe(false)
  expect(c.aindaNao).not.toContain('Use the vault keys')
})

test('gestão só aparece quando o acesso existe', () => {
  expect(comoComeca(GRUPOS_FERRAMENTAS).jaPode.some((x) => x.includes('agents'))).toBe(false)
})
