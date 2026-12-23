import { expect, test } from 'bun:test'
import type { Mensagem } from '@broto/tipos'
import { agrupa, rotuloDoDia } from './agrupa'

const DIA = 86_400_000
const agora = new Date(2026, 11, 16, 12).getTime()
const m = (id: string, autorId: string, em: number): Mensagem => ({
  id,
  conversaId: 'c',
  threadId: null,
  autorTipo: autorId === 'eu' ? 'pessoa' : 'agente',
  autorId,
  texto: id,
  partes: [],
  execucaoId: null,
  criadoEm: em,
})

test('groups consecutive messages from the same author and marks the days', () => {
  const itens = agrupa(
    [
      m('a', 'sol', agora - DIA),
      m('b', 'eu', agora - 60_000),
      m('c', 'sol', agora - 30_000),
      m('d', 'sol', agora),
    ],
    agora,
  )
  expect(
    itens.map((i) =>
      i.tipo === 'dia' ? i.rotulo : `${i.chave}${i.primeira ? '^' : ''}${i.ultima ? '$' : ''}`,
    ),
  ).toEqual(['Yesterday', 'a^$', 'Today', 'b^$', 'c^', 'd$'])
})

test('day label', () => {
  expect(rotuloDoDia(agora, agora)).toBe('Today')
  expect(rotuloDoDia(agora - 3 * DIA, agora)).toBe('Sunday')
  expect(rotuloDoDia(agora - 30 * DIA, agora)).toBe('11/16/2026')
})
