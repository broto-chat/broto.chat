import { expect, test } from 'bun:test'
import {
  canExpand,
  canReduce,
  conversationScope,
  isAccess,
  smallerAccess,
  validReductions,
} from './conversationScope'

const agent = { id: 'seiva', acessos: { arquivos: 'escrever', comandos: 'nenhum', web: 'ler' } as const }

const item = (e: ReturnType<typeof conversationScope>, group: string) =>
  [...e.pode, ...e.naoPode].find((i) => i.grupo === group)

test('without reductions, the agent access holds and the disabled one shows with a reason', () => {
  const e = conversationScope(agent, null, {})
  expect(e.restrito).toBe(false)
  expect(item(e, 'arquivos')).toMatchObject({ acesso: 'escrever', motivo: null })
  expect(e.naoPode.find((i) => i.grupo === 'comandos')?.motivo).toBe('desligado-no-agente')
  // gestão só por escolha: fora do principal, não pode
  expect(e.naoPode.find((i) => i.grupo === 'gestao')?.motivo).toBe('desligado-no-agente')
})

test('the conversation only reduces: asking for more than the agent has does not widen', () => {
  const e = conversationScope(agent, null, { web: 'escrever', comandos: 'escrever', arquivos: 'ler' })
  expect(item(e, 'web')?.acesso).toBe('ler')
  expect(item(e, 'comandos')?.acesso).toBe('nenhum')
  expect(item(e, 'arquivos')).toMatchObject({ acesso: 'ler', doAgente: 'escrever' })
})

test('removing a group in the conversation becomes cannot with the right reason', () => {
  const e = conversationScope(agent, null, { arquivos: 'nenhum' })
  expect(e.naoPode.find((i) => i.grupo === 'arquivos')?.motivo).toBe('tirado-na-conversa')
})

test('read failure: everything is left out, the most restrictive', () => {
  const e = conversationScope(agent, null, null)
  expect(e.restrito).toBe(true)
  expect(e.pode).toEqual([])
  expect(e.naoPode.every((i) => i.acesso === 'nenhum' && i.motivo === 'escopo-ilegivel')).toBe(true)
})

test('reducing and widening respect the agent cap', () => {
  expect(smallerAccess('escrever', 'ler')).toBe('ler')
  expect(canReduce('escrever', 'ler')).toBe(true)
  expect(canReduce('ler', 'ler')).toBe(false)
  expect(canReduce('ler', 'escrever')).toBe(false)
  expect(canExpand('nenhum', 'ler', 'escrever')).toBe(true)
  expect(canExpand('ler', 'escrever', 'ler')).toBe(false)
  expect(canExpand('ler', 'ler', 'escrever')).toBe(false)
})

test('reductions from the database: an unknown group goes out, invalid access becomes none', () => {
  expect(validReductions({ arquivos: 'ler', inventado: 'nenhum', web: 'tudo', comandos: 3 })).toEqual({
    arquivos: 'ler',
    web: 'nenhum',
    comandos: 'nenhum',
  })
  expect(validReductions(null)).toEqual({})
  expect(validReductions(['arquivos'])).toEqual({})
})

test('built-in keys of the object do not pass as access', () => {
  for (const x of ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf'])
    expect(isAccess(x)).toBe(false)
  expect(isAccess('ler')).toBe(true)
  const r = validReductions({ arquivos: 'toString', web: 'constructor', comandos: '__proto__' })
  expect(r).toEqual({ arquivos: 'nenhum', web: 'nenhum', comandos: 'nenhum' })
  const raw = JSON.parse('{"__proto__": "escrever", "toString": "escrever"}')
  expect(validReductions(raw)).toEqual({})
})

test('conversationScope does not trust the request: invalid means none', () => {
  const dirty = { arquivos: 'toString', web: 'constructor' } as unknown as Record<string, 'ler'>
  const e = conversationScope(agent, null, dirty)
  expect(e.pode.some((i) => !isAccess(i.acesso))).toBe(false)
  expect(item(e, 'arquivos')).toMatchObject({ acesso: 'nenhum', motivo: 'tirado-na-conversa' })
  expect(item(e, 'web')).toMatchObject({ acesso: 'nenhum', motivo: 'tirado-na-conversa' })
  // herdado do protótipo não conta como pedido
  expect(item(conversationScope(agent, null, {}), 'arquivos')?.acesso).toBe('escrever')
})
