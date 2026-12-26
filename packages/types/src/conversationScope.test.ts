import { expect, test } from 'bun:test'
import {
  canExpand,
  canReduce,
  conversationScope,
  isAccess,
  smallerAccess,
  validReductions,
} from './conversationScope'

const agent = { id: 'seiva', acessos: { files: 'write', commands: 'none', web: 'read' } as const }

const item = (e: ReturnType<typeof conversationScope>, group: string) =>
  [...e.pode, ...e.naoPode].find((i) => i.grupo === group)

test('without reductions, the agent access holds and the disabled one shows with a reason', () => {
  const e = conversationScope(agent, null, {})
  expect(e.restrito).toBe(false)
  expect(item(e, 'files')).toMatchObject({ acesso: 'write', motivo: null })
  expect(e.naoPode.find((i) => i.grupo === 'commands')?.motivo).toBe('desligado-no-agente')
  // gestão só por escolha: fora do principal, não pode
  expect(e.naoPode.find((i) => i.grupo === 'management')?.motivo).toBe('desligado-no-agente')
})

test('the conversation only reduces: asking for more than the agent has does not widen', () => {
  const e = conversationScope(agent, null, { web: 'write', commands: 'write', files: 'read' })
  expect(item(e, 'web')?.acesso).toBe('read')
  expect(item(e, 'commands')?.acesso).toBe('none')
  expect(item(e, 'files')).toMatchObject({ acesso: 'read', doAgente: 'write' })
})

test('removing a group in the conversation becomes cannot with the right reason', () => {
  const e = conversationScope(agent, null, { files: 'none' })
  expect(e.naoPode.find((i) => i.grupo === 'files')?.motivo).toBe('tirado-na-conversa')
})

test('read failure: everything is left out, the most restrictive', () => {
  const e = conversationScope(agent, null, null)
  expect(e.restrito).toBe(true)
  expect(e.pode).toEqual([])
  expect(e.naoPode.every((i) => i.acesso === 'none' && i.motivo === 'escopo-ilegivel')).toBe(true)
})

test('reducing and widening respect the agent cap', () => {
  expect(smallerAccess('write', 'read')).toBe('read')
  expect(canReduce('write', 'read')).toBe(true)
  expect(canReduce('read', 'read')).toBe(false)
  expect(canReduce('read', 'write')).toBe(false)
  expect(canExpand('none', 'read', 'write')).toBe(true)
  expect(canExpand('read', 'write', 'read')).toBe(false)
  expect(canExpand('read', 'read', 'write')).toBe(false)
})

test('a reduction stored with the old group id is read with the new one', () => {
  expect(validReductions({ arquivos: 'read', web: 'none' })).toEqual({ files: 'read', web: 'none' })
  expect(validReductions({ arquivos: 'none', files: 'read' })).toEqual({ files: 'read' })
})

test('reductions from the database: an unknown group goes out, invalid access becomes none', () => {
  expect(validReductions({ files: 'read', inventado: 'none', web: 'tudo', commands: 3 })).toEqual({
    files: 'read',
    web: 'none',
    commands: 'none',
  })
  expect(validReductions(null)).toEqual({})
  expect(validReductions(['files'])).toEqual({})
})

test('built-in keys of the object do not pass as access', () => {
  for (const x of ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf'])
    expect(isAccess(x)).toBe(false)
  expect(isAccess('read')).toBe(true)
  const r = validReductions({ files: 'toString', web: 'constructor', commands: '__proto__' })
  expect(r).toEqual({ files: 'none', web: 'none', commands: 'none' })
  const raw = JSON.parse('{"__proto__": "write", "toString": "write"}')
  expect(validReductions(raw)).toEqual({})
})

test('conversationScope does not trust the request: invalid means none', () => {
  const dirty = { files: 'toString', web: 'constructor' } as unknown as Record<string, 'read'>
  const e = conversationScope(agent, null, dirty)
  expect(e.pode.some((i) => !isAccess(i.acesso))).toBe(false)
  expect(item(e, 'files')).toMatchObject({ acesso: 'none', motivo: 'tirado-na-conversa' })
  expect(item(e, 'web')).toMatchObject({ acesso: 'none', motivo: 'tirado-na-conversa' })
  // herdado do protótipo não conta como pedido
  expect(item(conversationScope(agent, null, {}), 'files')?.acesso).toBe('write')
})
