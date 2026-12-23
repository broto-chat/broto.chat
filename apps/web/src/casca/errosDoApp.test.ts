import { expect, test } from 'bun:test'
import { criaRelator, relatoDe } from './errosDoApp'

test('erro vira relato com tipo, mensagem, pilha e tela', () => {
  const r = relatoDe(new TypeError('x is undefined'), '/w/abc/conversa')
  expect(r.tipo).toBe('TypeError')
  expect(r.mensagem).toBe('x is undefined')
  expect(r.pilha).toContain('x is undefined')
  expect(r.onde).toBe('/w/abc/conversa')
  expect(relatoDe('falhou', '/')).toEqual({ tipo: 'Erro', mensagem: 'falhou', onde: '/' })
  expect(relatoDe(undefined, '/').mensagem).toBe('sem detalhe')
})

test('textos longos são cortados no limite do servidor', () => {
  const r = relatoDe(new Error('m'.repeat(5000)), 'o'.repeat(500))
  expect(r.mensagem).toHaveLength(2000)
  expect(r.onde).toHaveLength(300)
  expect(r.pilha?.length).toBeLessThanOrEqual(8000)
})

test('o mesmo erro vai uma vez só, e no máximo o limite por sessão', () => {
  const enviados: string[] = []
  const relata = criaRelator((r) => enviados.push(r.mensagem), 3)
  relata({ tipo: 'E', mensagem: 'a' })
  relata({ tipo: 'E', mensagem: 'a' })
  relata({ tipo: 'E', mensagem: 'b' })
  relata({ tipo: 'E', mensagem: 'c' })
  relata({ tipo: 'E', mensagem: 'd' })
  expect(enviados).toEqual(['a', 'b', 'c'])
})
