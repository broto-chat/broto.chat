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

describe('quem foi chamado', () => {
  test('por @, pelo nome no começo e pelo nome com vírgula', () => {
    expect(marcadosNoTexto('@rui pode começar a #1', time)).toEqual(['rui'])
    expect(marcadosNoTexto('Max, refina essa tarefa', time)).toEqual(['max'])
    expect(marcadosNoTexto('oi lia tudo certo?', time)).toEqual(['lia'])
    expect(marcadosNoTexto('Tarefa pronta. Lia: revisa o PR', time)).toEqual(['lia'])
  })

  test('falar de alguém no meio da frase não chama', () => {
    expect(marcadosNoTexto('O Rui ainda não começou a tarefa', time)).toEqual([])
    expect(marcadosNoTexto('eu lia o código ontem', time)).toEqual([])
    expect(marcadosNoTexto('email@max.com', time)).toEqual([])
  })
})

describe('quem responde sem marca', () => {
  const ag = (id: string, em: number) => ({ autorTipo: 'agente' as const, autorId: id, criadoEm: em })
  const pessoa = (em: number) => ({ autorTipo: 'pessoa' as const, autorId: 'p', criadoEm: em })

  test('na thread, o último agente da thread', () => {
    expect(
      quemRespondeSemMarca({
        agora: 100,
        agentesDoCanal: ['max', 'rui'],
        thread: [ag('max', 1), ag('rui', 2), pessoa(3)],
        canal: [],
      }),
    ).toBe('rui')
  })

  test('no canal, quem falou por último nas últimas horas; senão o único agente', () => {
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

describe('cadeia, repetição e promessa', () => {
  test('profundidade sai da chave', () => {
    expect(profundidadeDaChave('marca:m1:rui:3')).toBe(3)
    expect(profundidadeDaChave('fala:m1:rui')).toBe(1)
    expect(profundidadeDaChave('mensagem:m1:rui')).toBe(0)
  })

  test('status repetido é quase igual; status novo não', () => {
    const a =
      'A Tarefa #1 continua sem dev. O Enrick ainda não liberou o GitHub para o Rui, então a conferência da api segue parada.'
    const b =
      'A Tarefa #1 ainda não tem dev. O Enrick ainda não respondeu o pedido de acesso ao GitHub para o Rui, e sem isso o Rui não consegue conferir a api.'
    const c = 'O Rui começou a Tarefa #1: criou as duas branches e abriu o PR 301 para a develop.'
    expect(quaseIgual(a, b, 0.35)).toBe(true)
    expect(quaseIgual(a, c, 0.35)).toBe(false)
  })

  test('promessa de voltar vira minutos', () => {
    expect(prometeuVoltar('Volto a olhar daqui a duas horas.')).toBe(120)
    expect(prometeuVoltar('Pedi ao Rui. Te conto assim que ele responder.')).toBe(30)
    expect(prometeuVoltar('Volto aqui daqui a 15 min')).toBe(15)
    expect(prometeuVoltar('Checagens rodando; sigo quando terminarem.')).toBe(30)
    expect(prometeuVoltar('Aguardando o fim das checagens para abrir os PRs.')).toBe(30)
    expect(prometeuVoltar('Pronto, o PR está aberto.')).toBeNull()
  })
})

describe('textos em inglês', () => {
  test('saudação antes do nome e promessa de voltar', () => {
    const time = [{ id: 'lia', nome: 'Lia' }]
    expect(marcadosNoTexto('hey lia all good?', time)).toEqual(['lia'])
    expect(prometeuVoltar("I'll check back in 5 minutes")).toBe(5)
    expect(prometeuVoltar("I'll get back to you once it finishes")).toBe(30)
    expect(prometeuVoltar('here is the answer')).toBeNull()
  })
})
