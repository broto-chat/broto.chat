import { expect, test } from 'bun:test'
import { createReporter, reportOf } from './appErrors'

test('an error becomes a report with type, message, stack and screen', () => {
  const r = reportOf(new TypeError('x is undefined'), '/w/abc/conversa')
  expect(r.tipo).toBe('TypeError')
  expect(r.mensagem).toBe('x is undefined')
  expect(r.pilha).toContain('x is undefined')
  expect(r.onde).toBe('/w/abc/conversa')
  expect(reportOf('falhou', '/')).toEqual({ tipo: 'Erro', mensagem: 'falhou', onde: '/' })
  expect(reportOf(undefined, '/').mensagem).toBe('sem detalhe')
})

test('long texts are cut at the server limit', () => {
  const r = reportOf(new Error('m'.repeat(5000)), 'o'.repeat(500))
  expect(r.mensagem).toHaveLength(2000)
  expect(r.onde).toHaveLength(300)
  expect(r.pilha?.length).toBeLessThanOrEqual(8000)
})

test('the same error goes only once, and at most the limit per session', () => {
  const sent: string[] = []
  const report = createReporter((r) => sent.push(r.mensagem), 3)
  report({ tipo: 'E', mensagem: 'a' })
  report({ tipo: 'E', mensagem: 'a' })
  report({ tipo: 'E', mensagem: 'b' })
  report({ tipo: 'E', mensagem: 'c' })
  report({ tipo: 'E', mensagem: 'd' })
  expect(sent).toEqual(['a', 'b', 'c'])
})
