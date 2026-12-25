import { expect, test } from 'bun:test'
import { englishAccesses } from './renamedValues'

test('with the former and the current name of a group, the most restrictive level wins', () => {
  const both = { arquivos: 'none', files: 'write', commands: 'write', comandos: 'read' } as const
  expect(englishAccesses(both)).toEqual({ files: 'none', commands: 'read' })
  expect(englishAccesses({ files: 'none', arquivos: 'write', web: 'read' })).toEqual({
    files: 'none',
    web: 'read',
  })
})
