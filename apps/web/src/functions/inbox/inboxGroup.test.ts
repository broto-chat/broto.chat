import { describe, expect, test } from 'bun:test'
import type { InboxItem } from '@broto/types'
import { groupFailures } from './inboxGroup'

const admin = { accounts: true, apps: true }

const failure = (key: string, at: number, author: string, erro: InboxItem['erro']): InboxItem => ({
  chave: key,
  tipo: 'falha',
  titulo: 'Failed',
  texto: 'raw',
  em: at,
  agenteId: null,
  autor: author,
  alvo: { tela: 'conversa', conversaId: key },
  pendente: false,
  ...(erro ? { erro } : {}),
})

const expired = { codigo: 'login_expirado', provedor: 'Claude', detalhe: 'expired' }

describe('inbox: repeated failures', () => {
  test('same code and provider become one item that names who stopped', () => {
    const r = groupFailures(
      [failure('a', 1, 'Lia', expired), failure('b', 5, 'Davi', expired), failure('c', 2, 'Caio', expired)],
      admin,
    )
    expect(r).toHaveLength(1)
    expect(r[0]?.vezes).toBe(3)
    expect(r[0]?.chaves).toEqual(['a', 'b', 'c'])
    expect(r[0]?.em).toBe(5)
    expect(r[0]?.titulo).toBe('The Claude account sign-in expired.')
    expect(r[0]?.texto).toBe('Lia, Davi, and Caio stopped answering.')
    expect(r[0]?.button?.page).toBe('ia')
  })

  test('more than three names are counted', () => {
    const r = groupFailures(
      ['Lia', 'Davi', 'Caio', 'Teo'].map((n, i) => failure(n, i, n, expired)),
      admin,
    )
    expect(r[0]?.texto).toBe('Lia, Davi, Caio and 1 more stopped answering.')
  })

  test('without permission there is no button and the text says who to talk to', () => {
    const r = groupFailures([failure('a', 1, 'Lia', expired)], { accounts: false, apps: false })
    expect(r[0]?.button).toBeNull()
    expect(r[0]?.texto).toBe("Lia stopped answering. Ask whoever looks after the team's AI accounts.")
  })

  test('different codes stay apart and old items show a clean line', () => {
    const r = groupFailures(
      [
        failure('a', 1, 'Lia', expired),
        failure('b', 2, 'Lia', { codigo: 'credito_esgotado', provedor: 'Claude', detalhe: 'x' }),
        failure('c', 3, 'Lia', { detalhe: 'The tool stopped {"session_id":"1"}' }),
      ],
      admin,
    )
    expect(r).toHaveLength(3)
    expect(r[2]?.texto).toBe('The tool stopped')
  })

  test('items that are not failures pass through unchanged', () => {
    const m = { ...failure('m', 1, 'Lia', undefined), tipo: 'mencao' as const }
    expect(groupFailures([m, m], admin)).toHaveLength(2)
  })
})
