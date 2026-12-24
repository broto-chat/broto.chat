import { expect, test } from 'bun:test'
import { criaRelator, relatoDe } from './errosDoApp'

test('an error becomes a report with type, message, stack and screen', () => {
  const r = relatoDe(new TypeError('x is undefined'), '/w/abc/conversa')
  expect(r.tipo).toBe('TypeError')
  expect(r.mensagem).toBe('x is undefined')
  expect(r.pilha).toContain('x is undefined')
  expect(r.onde).toBe('/w/abc/conversa')
  expect(relatoDe('falhou', '/')).toEqual({ tipo: 'Erro', mensagem: 'falhou', onde: '/' })
  expect(relatoDe(undefined, '/').mensagem).toBe('sem detalhe')
})

test('long texts are cut at the server limit', () => {
  const r = relatoDe(new Error('m'.repeat(5000)), 'o'.repeat(500))
  expect(r.mensagem).toHaveLength(2000)
  expect(r.onde).toHaveLength(300)
  expect(r.pilha?.length).toBeLessThanOrEqual(8000)
})

test('the same error goes only once, and at most the limit per session', () => {
  const enviados: string[] = []
  const relata = criaRelator((r) => enviados.push(r.mensagem), 3)
  relata({ tipo: 'E', mensagem: 'a' })
  relata({ tipo: 'E', mensagem: 'a' })
  relata({ tipo: 'E', mensagem: 'b' })
  relata({ tipo: 'E', mensagem: 'c' })
  relata({ tipo: 'E', mensagem: 'd' })
  expect(enviados).toEqual(['a', 'b', 'c'])
})
