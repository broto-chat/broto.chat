import { describe, expect, test } from 'bun:test'
import type { Mensagem, Parte } from '@broto/tipos'
import { juntaErrosRepetidos } from './errosRepetidos'

const erro = (codigo: string, conta = 'Claude Code'): Parte => ({ tipo: 'erro', texto: 'x', codigo, conta })
const msg = (id: string, partes: Parte[], extra: Partial<Mensagem> = {}) =>
  ({ id, autorTipo: 'agente', autorId: 'a1', texto: '', partes, ...extra }) as Mensagem

describe('the same error again in the conversation', () => {
  test('repeated in a row becomes one bubble, the newest, with the count', () => {
    const r = juntaErrosRepetidos([
      msg('1', [erro('login_expirado')]),
      msg('2', [erro('login_expirado')]),
      msg('3', [erro('login_expirado')]),
    ])
    expect(r.map((x) => [x.m.id, x.vezes, x.ids])).toEqual([['3', 3, ['1', '2', '3']]])
  })
  test('another code, account or agent stays apart', () => {
    const r = juntaErrosRepetidos([
      msg('1', [erro('login_expirado')]),
      msg('2', [erro('credito_esgotado')]),
      msg('3', [erro('credito_esgotado', 'OpenAI')]),
      msg('4', [erro('credito_esgotado', 'OpenAI')], { autorId: 'a2' }),
    ])
    expect(r.map((x) => x.vezes)).toEqual([1, 1, 1, 1])
  })
  test('a message in between, or an error that came with other content, never disappears', () => {
    const r = juntaErrosRepetidos([
      msg('1', [erro('login_expirado')]),
      msg('2', [], { autorTipo: 'pessoa', texto: 'e agora?' }),
      msg('3', [erro('login_expirado')], { texto: 'parcial' }),
      msg('4', [erro('login_expirado')]),
      msg('5', [erro('login_expirado')], { respostas: 1 }),
    ])
    expect(r.map((x) => x.m.id)).toEqual(['1', '2', '3', '4', '5'])
  })
})
