import { expect, test } from 'bun:test'
import { editsManagerPrompt } from './tools'

const agent = { id: 'a', funcao: 'Apoio', instrucoes: 'x' }

test('a new prompt counts only for an agent with management access', () => {
  const plain = { ...agent, acessos: {} }
  const managing = { ...agent, acessos: { management: 'write' as const } }
  expect(editsManagerPrompt(plain, { instrucoes: 'y' }, null)).toBe(false)
  expect(editsManagerPrompt(plain, { instrucoes: 'y' }, 'a')).toBe(true)
  expect(editsManagerPrompt(managing, { funcao: 'Outra' }, null)).toBe(true)
  expect(editsManagerPrompt(managing, { funcao: 'Apoio', instrucoes: 'x' }, null)).toBe(false)
  expect(editsManagerPrompt(managing, {}, null)).toBe(false)
})
