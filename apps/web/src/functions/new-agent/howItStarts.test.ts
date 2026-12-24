import { expect, test } from 'bun:test'
import { TOOL_GROUPS } from '@broto/types'
import { howItStarts } from './howItStarts'

test('default: no terminal and with the vault key names', () => {
  const c = howItStarts(TOOL_GROUPS)
  expect(c.jaPode).toContain('Sees the names of the vault keys, never the values')
  expect(c.jaPode.some((x) => x.includes('terminal'))).toBe(false)
  expect(c.aindaNao).toEqual(['Your apps and accounts', 'Terminal', 'Use the vault keys'])
})

test('Dev and QA show the terminal in "You can already"', () => {
  const c = howItStarts(TOOL_GROUPS, { comandos: 'escrever' })
  expect(c.jaPode).toContain('Uses the terminal in its folder')
  expect(c.aindaNao).not.toContain('Terminal')
})

test('imported agent follows the file', () => {
  const c = howItStarts(TOOL_GROUPS, { cofre: 'escrever', web: 'nenhum' })
  expect(c.jaPode).toContain('Uses the vault keys without seeing the values')
  expect(c.jaPode.some((x) => x.includes('web'))).toBe(false)
  expect(c.aindaNao).not.toContain('Use the vault keys')
})

test('management only appears when access exists', () => {
  expect(howItStarts(TOOL_GROUPS).jaPode.some((x) => x.includes('agents'))).toBe(false)
})
