import { expect, test } from 'bun:test'
import {
  ehAcesso,
  escopoConversa,
  menorAcesso,
  podeAmpliar,
  podeReduzir,
  reducoesValidas,
} from './escopoConversa'

const agente = { id: 'seiva', acessos: { arquivos: 'escrever', comandos: 'nenhum', web: 'ler' } as const }

const item = (e: ReturnType<typeof escopoConversa>, grupo: string) =>
  [...e.pode, ...e.naoPode].find((i) => i.grupo === grupo)

test('without reductions, the agent access holds and the disabled one shows with a reason', () => {
  const e = escopoConversa(agente, null, {})
  expect(e.restrito).toBe(false)
  expect(item(e, 'arquivos')).toMatchObject({ acesso: 'escrever', motivo: null })
  expect(e.naoPode.find((i) => i.grupo === 'comandos')?.motivo).toBe('desligado-no-agente')
  // gestão só por escolha: fora do principal, não pode
  expect(e.naoPode.find((i) => i.grupo === 'gestao')?.motivo).toBe('desligado-no-agente')
})

test('the conversation only reduces: asking for more than the agent has does not widen', () => {
  const e = escopoConversa(agente, null, { web: 'escrever', comandos: 'escrever', arquivos: 'ler' })
  expect(item(e, 'web')?.acesso).toBe('ler')
  expect(item(e, 'comandos')?.acesso).toBe('nenhum')
  expect(item(e, 'arquivos')).toMatchObject({ acesso: 'ler', doAgente: 'escrever' })
})

test('removing a group in the conversation becomes cannot with the right reason', () => {
  const e = escopoConversa(agente, null, { arquivos: 'nenhum' })
  expect(e.naoPode.find((i) => i.grupo === 'arquivos')?.motivo).toBe('tirado-na-conversa')
})

test('read failure: everything is left out, the most restrictive', () => {
  const e = escopoConversa(agente, null, null)
  expect(e.restrito).toBe(true)
  expect(e.pode).toEqual([])
  expect(e.naoPode.every((i) => i.acesso === 'nenhum' && i.motivo === 'escopo-ilegivel')).toBe(true)
})

test('reducing and widening respect the agent cap', () => {
  expect(menorAcesso('escrever', 'ler')).toBe('ler')
  expect(podeReduzir('escrever', 'ler')).toBe(true)
  expect(podeReduzir('ler', 'ler')).toBe(false)
  expect(podeReduzir('ler', 'escrever')).toBe(false)
  expect(podeAmpliar('nenhum', 'ler', 'escrever')).toBe(true)
  expect(podeAmpliar('ler', 'escrever', 'ler')).toBe(false)
  expect(podeAmpliar('ler', 'ler', 'escrever')).toBe(false)
})

test('reductions from the database: an unknown group goes out, invalid access becomes none', () => {
  expect(reducoesValidas({ arquivos: 'ler', inventado: 'nenhum', web: 'tudo', comandos: 3 })).toEqual({
    arquivos: 'ler',
    web: 'nenhum',
    comandos: 'nenhum',
  })
  expect(reducoesValidas(null)).toEqual({})
  expect(reducoesValidas(['arquivos'])).toEqual({})
})

test('built-in keys of the object do not pass as access', () => {
  for (const x of ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf'])
    expect(ehAcesso(x)).toBe(false)
  expect(ehAcesso('ler')).toBe(true)
  const r = reducoesValidas({ arquivos: 'toString', web: 'constructor', comandos: '__proto__' })
  expect(r).toEqual({ arquivos: 'nenhum', web: 'nenhum', comandos: 'nenhum' })
  const bruto = JSON.parse('{"__proto__": "escrever", "toString": "escrever"}')
  expect(reducoesValidas(bruto)).toEqual({})
})

test('conversationScope does not trust the request: invalid means none', () => {
  const sujo = { arquivos: 'toString', web: 'constructor' } as unknown as Record<string, 'ler'>
  const e = escopoConversa(agente, null, sujo)
  expect(e.pode.some((i) => !ehAcesso(i.acesso))).toBe(false)
  expect(item(e, 'arquivos')).toMatchObject({ acesso: 'nenhum', motivo: 'tirado-na-conversa' })
  expect(item(e, 'web')).toMatchObject({ acesso: 'nenhum', motivo: 'tirado-na-conversa' })
  // herdado do protótipo não conta como pedido
  expect(item(escopoConversa(agente, null, {}), 'arquivos')?.acesso).toBe('escrever')
})
