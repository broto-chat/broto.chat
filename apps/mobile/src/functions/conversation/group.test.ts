import { expect, test } from 'bun:test'
import type { Message } from '@broto/types'
import { dayLabel, group } from './group'

const DAY = 86_400_000
const now = new Date(2026, 11, 16, 12).getTime()
const m = (id: string, authorId: string, at: number): Message => ({
  id,
  conversaId: 'c',
  threadId: null,
  autorTipo: authorId === 'eu' ? 'person' : 'agent',
  autorId: authorId,
  texto: id,
  partes: [],
  execucaoId: null,
  criadoEm: at,
})

test('groups consecutive messages from the same author and marks the days', () => {
  const items = group(
    [m('a', 'sol', now - DAY), m('b', 'eu', now - 60_000), m('c', 'sol', now - 30_000), m('d', 'sol', now)],
    now,
  )
  expect(
    items.map((i) =>
      i.tipo === 'dia' ? i.rotulo : `${i.chave}${i.primeira ? '^' : ''}${i.ultima ? '$' : ''}`,
    ),
  ).toEqual(['Yesterday', 'a^$', 'Today', 'b^$', 'c^', 'd$'])
})

test('day label', () => {
  expect(dayLabel(now, now)).toBe('Today')
  expect(dayLabel(now - 3 * DAY, now)).toBe('Sunday')
  expect(dayLabel(now - 30 * DAY, now)).toBe('11/16/2026')
})
