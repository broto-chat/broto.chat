import { expect, test } from 'bun:test'
import {
  canExpand,
  canReduce,
  conversationScope,
  isAccess,
  smallerAccess,
  validReductions,
} from './conversationScope'

const agent = { id: 'seiva', acessos: { arquivos: 'write', comandos: 'none', web: 'read' } as const }

const item = (e: ReturnType<typeof conversationScope>, group: string) =>
  [...e.pode, ...e.naoPode].find((i) => i.grupo === group)

test('without reductions, the agent access holds and the disabled one shows with a reason', () => {
  const e = conversationScope(agent, null, {})
  expect(e.restrito).toBe(false)
  expect(item(e, 'arquivos')).toMatchObject({ acesso: 'write', motivo: null })
  expect(e.naoPode.find((i) => i.grupo === 'comandos')?.motivo).toBe('desligado-no-agente')
  // gestão só por escolha: fora do principal, não pode
  expect(e.naoPode.find((i) => i.grupo === 'gestao')?.motivo).toBe('desligado-no-agente')
})

test('the conversation only reduces: asking for more than the agent has does not widen', () => {
  const e = conversationScope(agent, null, { web: 'write', comandos: 'write', arquivos: 'read' })
  expect(item(e, 'web')?.acesso).toBe('read')
  expect(item(e, 'comandos')?.acesso).toBe('none')
  expect(item(e, 'arquivos')).toMatchObject({ acesso: 'read', doAgente: 'write' })
})

test('removing a group in the conversation becomes cannot with the right reason', () => {
  const e = conversationScope(agent, null, { arquivos: 'none' })
  expect(e.naoPode.find((i) => i.grupo === 'arquivos')?.motivo).toBe('tirado-na-conversa')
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

test('reductions from the database: an unknown group goes out, invalid access becomes none', () => {
  expect(validReductions({ arquivos: 'read', inventado: 'none', web: 'tudo', comandos: 3 })).toEqual({
    arquivos: 'read',
    web: 'none',
    comandos: 'none',
  })
  expect(validReductions(null)).toEqual({})
  expect(validReductions(['arquivos'])).toEqual({})
})

test('built-in keys of the object do not pass as access', () => {
  for (const x of ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf'])
    expect(isAccess(x)).toBe(false)
  expect(isAccess('read')).toBe(true)
  const r = validReductions({ arquivos: 'toString', web: 'constructor', comandos: '__proto__' })
  expect(r).toEqual({ arquivos: 'none', web: 'none', comandos: 'none' })
  const raw = JSON.parse('{"__proto__": "write", "toString": "write"}')
  expect(validReductions(raw)).toEqual({})
})

test('conversationScope does not trust the request: invalid means none', () => {
  const dirty = { arquivos: 'toString', web: 'constructor' } as unknown as Record<string, 'read'>
  const e = conversationScope(agent, null, dirty)
  expect(e.pode.some((i) => !isAccess(i.acesso))).toBe(false)
  expect(item(e, 'arquivos')).toMatchObject({ acesso: 'none', motivo: 'tirado-na-conversa' })
  expect(item(e, 'web')).toMatchObject({ acesso: 'none', motivo: 'tirado-na-conversa' })
  // herdado do protótipo não conta como pedido
  expect(item(conversationScope(agent, null, {}), 'arquivos')?.acesso).toBe('write')
})
