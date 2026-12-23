import { describe, expect, test } from 'bun:test'
import {
  marcadosNoTexto,
  profundidadeDaChave,
  prometeuVoltar,
  quaseIgual,
  quemRespondeSemMarca,
} from './fluxos'

const time = [
  { id: 'max', nome: 'Max' },
  { id: 'rui', nome: 'Rui' },
  { id: 'lia', nome: 'Lia' },
]

describe('who was called', () => {
  test('by @, by the name at the start and by the name with a comma', () => {
    expect(marcadosNoTexto('@rui can start #1', time)).toEqual(['rui'])
    expect(marcadosNoTexto('Max, refina essa tarefa', time)).toEqual(['max'])
    expect(marcadosNoTexto('oi lia tudo certo?', time)).toEqual(['lia'])
    expect(marcadosNoTexto('Tarefa pronta. Lia: revisa o PR', time)).toEqual(['lia'])
  })

  test('mentioning someone mid-sentence does not call them', () => {
    expect(marcadosNoTexto('Then Rui has not started the task yet', time)).toEqual([])
    expect(marcadosNoTexto('I read the code yesterday', time)).toEqual([])
    expect(marcadosNoTexto('email@max.com', time)).toEqual([])
  })
})

describe('who answers without a tag', () => {
  const ag = (id: string, em: number) => ({ autorTipo: 'agente' as const, autorId: id, criadoEm: em })
  const pessoa = (em: number) => ({ autorTipo: 'pessoa' as const, autorId: 'p', criadoEm: em })

  test('in a thread, the last agent of the thread', () => {
    expect(
      quemRespondeSemMarca({
        agora: 100,
        agentesDoCanal: ['max', 'rui'],
        thread: [ag('max', 1), ag('rui', 2), pessoa(3)],
        canal: [],
      }),
    ).toBe('rui')
  })

  test('in a channel, whoever spoke last in the last hours; otherwise the only agent', () => {
    const h = 3_600_000
    expect(
      quemRespondeSemMarca({
        agora: 10 * h,
        agentesDoCanal: ['max', 'rui'],
        thread: [],
        canal: [ag('max', 9 * h)],
      }),
    ).toBe('max')
    expect(
      quemRespondeSemMarca({
        agora: 10 * h,
        agentesDoCanal: ['max', 'rui'],
        thread: [],
        canal: [ag('max', 1 * h)],
      }),
    ).toBeNull()
    expect(quemRespondeSemMarca({ agora: 10 * h, agentesDoCanal: ['max'], thread: [], canal: [] })).toBe(
      'max',
    )
  })
})

describe('chain, repetition and promise', () => {
  test('depth comes from the key', () => {
    expect(profundidadeDaChave('marca:m1:rui:3')).toBe(3)
    expect(profundidadeDaChave('fala:m1:rui')).toBe(1)
    expect(profundidadeDaChave('mensagem:m1:rui')).toBe(0)
  })

  test('a repeated status is almost equal; a new status is not', () => {
    const a =
      'Task #1 still has no dev. Enrick has not yet granted GitHub access to Rui, so the api check is still stopped.'
    const b =
      'Task #1 still has no dev. Enrick has not yet answered the GitHub access request for Rui, and without it Rui cannot check the api.'
    const c = 'Rui started Task #1: created both branches and opened PR 301 into develop.'
    expect(quaseIgual(a, b, 0.35)).toBe(true)
    expect(quaseIgual(a, c, 0.35)).toBe(false)
  })

  test('a promise to come back becomes minutes', () => {
    expect(prometeuVoltar('Volto a olhar daqui a duas horas.')).toBe(120)
    expect(prometeuVoltar('Pedi ao Rui. Te conto assim que ele responder.')).toBe(30)
    expect(prometeuVoltar('Volto aqui daqui a 15 min')).toBe(15)
    expect(prometeuVoltar('Checagens rodando; sigo quando terminarem.')).toBe(30)
    expect(prometeuVoltar('Aguardando o fim das checagens para abrir os PRs.')).toBe(30)
    expect(prometeuVoltar('Pronto, o PR está aberto.')).toBeNull()
  })
})

describe('English texts', () => {
  test('greeting before the name and promise to come back', () => {
    const time = [{ id: 'lia', nome: 'Lia' }]
    expect(marcadosNoTexto('hey lia all good?', time)).toEqual(['lia'])
    expect(prometeuVoltar("I'll check back in 5 minutes")).toBe(5)
    expect(prometeuVoltar("I'll get back to you once it finishes")).toBe(30)
    expect(prometeuVoltar('here is the answer')).toBeNull()
  })
})
