import { describe, expect, test } from 'bun:test'
import type { InboxItem } from '@broto/types'
import { groupFailures, isWithoutAccount } from './inboxGroup'

const failure = (key: string, text: string, at: number, title = 'Falhou'): InboxItem => ({
  chave: key,
  tipo: 'falha',
  titulo: title,
  texto: text,
  em: at,
  agenteId: null,
  autor: 'Ana',
  alvo: { tela: 'conversa', conversaId: key },
  pendente: false,
})

describe('inbox: repeated failures', () => {
  test('two "Missing Anthropic key" become one, ×2, with the new text', () => {
    const r = groupFailures([
      failure('a', 'Falta a chave da Anthropic. Cadastre em Configurações › Provedores.', 1),
      failure('b', 'Falta a chave da OpenAI. Cadastre em Configurações › Provedores.', 5),
    ])
    expect(r).toHaveLength(1)
    expect(r[0]?.vezes).toBe(2)
    expect(r[0]?.chaves).toEqual(['a', 'b'])
    expect(r[0]?.em).toBe(5)
    expect(r[0]?.titulo).toBe('No AI account connected.')
    expect(r[0]?.texto).toBe('Connect one so the agents can reply.')
    expect(r[0]?.semConta).toBe(true)
  })
  test('other failures group only if identical', () => {
    const r = groupFailures([failure('a', 'x', 1), failure('b', 'x', 2), failure('c', 'y', 3)])
    expect(r.map((i) => i.vezes)).toEqual([2, 1])
    expect(r[0]?.semConta).toBe(false)
  })
  test('items that are not failures pass through unchanged', () => {
    const m = { ...failure('m', 'Falta a chave da Anthropic', 1), tipo: 'mencao' as const }
    expect(isWithoutAccount(m)).toBe(false)
    expect(groupFailures([m, m])).toHaveLength(2)
  })
})
