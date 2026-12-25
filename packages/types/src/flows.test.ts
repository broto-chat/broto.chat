import { describe, expect, test } from 'bun:test'
import {
  equalAlmost,
  keyDepth,
  mentionedAgents,
  promisedReturn,
  textMarked,
  whoReplyWithoutMark,
} from './flows'

const time = [
  { id: 'max', nome: 'Max' },
  { id: 'rui', nome: 'Rui' },
  { id: 'lia', nome: 'Lia' },
]

describe('who was called', () => {
  test('by @, by the name at the start and by the name with a comma', () => {
    expect(textMarked('@rui can start #1', time)).toEqual(['rui'])
    expect(textMarked('Max, refina essa tarefa', time)).toEqual(['max'])
    expect(textMarked('oi lia tudo certo?', time)).toEqual(['lia'])
    expect(textMarked('Tarefa pronta. Lia: revisa o PR', time)).toEqual(['lia'])
  })

  test('mentioning someone mid-sentence does not call them', () => {
    expect(textMarked('Then Rui has not started the task yet', time)).toEqual([])
    expect(textMarked('I read the code yesterday', time)).toEqual([])
    expect(textMarked('email@max.com', time)).toEqual([])
  })
})

describe('compound names', () => {
  const team = [
    { id: 'teste', nome: 'Teste' },
    { id: 'nina', nome: 'Teste Nina' },
    { id: 'solo', nome: 'Nina' },
  ]
  const called = (t: string) => mentionedAgents(t, team).map((a) => a.id)

  test('@ takes the whole name, the longest one first', () => {
    expect(called('@Teste Nina, can you look?')).toEqual(['nina'])
    expect(called('(@teste nina)')).toEqual(['nina'])
    expect(called('@Teste and @Teste Nina')).toEqual(['teste', 'nina'])
    expect(called('@Teste Ninas')).toEqual(['teste'])
    expect(called('mail@Teste Nina')).toEqual([])
  })

  test('the name without @ follows the same rule', () => {
    expect(textMarked('Teste Nina, review it', team)).toEqual(['nina'])
    expect(textMarked('hi teste nina', team)).toEqual(['nina'])
  })

  test('the longer name wins even when it is not among the candidates', () => {
    expect(textMarked('@Teste Nina', [team[0] as (typeof team)[number]], team)).toEqual([])
  })
})

describe('who answers without a tag', () => {
  const agentEntry = (id: string, inIn: number) => ({
    autorTipo: 'agent' as const,
    autorId: id,
    criadoEm: inIn,
  })
  const person = (inIn: number) => ({ autorTipo: 'person' as const, autorId: 'p', criadoEm: inIn })

  test('in a thread, the last agent of the thread', () => {
    expect(
      whoReplyWithoutMark({
        agora: 100,
        agentesDoCanal: ['max', 'rui'],
        thread: [agentEntry('max', 1), agentEntry('rui', 2), person(3)],
        canal: [],
      }),
    ).toBe('rui')
  })

  test('in a channel, whoever spoke last in the last hours; otherwise the only agent', () => {
    const h = 3_600_000
    expect(
      whoReplyWithoutMark({
        agora: 10 * h,
        agentesDoCanal: ['max', 'rui'],
        thread: [],
        canal: [agentEntry('max', 9 * h)],
      }),
    ).toBe('max')
    expect(
      whoReplyWithoutMark({
        agora: 10 * h,
        agentesDoCanal: ['max', 'rui'],
        thread: [],
        canal: [agentEntry('max', 1 * h)],
      }),
    ).toBeNull()
    expect(whoReplyWithoutMark({ agora: 10 * h, agentesDoCanal: ['max'], thread: [], canal: [] })).toBe('max')
  })
})

describe('chain, repetition and promise', () => {
  test('depth comes from the key', () => {
    expect(keyDepth('marca:m1:rui:3')).toBe(3)
    expect(keyDepth('fala:m1:rui')).toBe(1)
    expect(keyDepth('mensagem:m1:rui')).toBe(0)
  })

  test('a repeated status is almost equal; a new status is not', () => {
    const a =
      'Task #1 still has no dev. Enrick has not yet granted GitHub access to Rui, so the api check is still stopped.'
    const b =
      'Task #1 still has no dev. Enrick has not yet answered the GitHub access request for Rui, and without it Rui cannot check the api.'
    const c = 'Rui started Task #1: created both branches and opened PR 301 into develop.'
    expect(equalAlmost(a, b, 0.35)).toBe(true)
    expect(equalAlmost(a, c, 0.35)).toBe(false)
  })

  test('a promise to come back becomes minutes', () => {
    expect(promisedReturn('Volto a olhar daqui a duas horas.')).toBe(120)
    expect(promisedReturn('Pedi ao Rui. Te conto assim que ele responder.')).toBe(30)
    expect(promisedReturn('Volto aqui daqui a 15 min')).toBe(15)
    expect(promisedReturn('Checagens rodando; sigo quando terminarem.')).toBe(30)
    expect(promisedReturn('Aguardando o fim das checagens para abrir os PRs.')).toBe(30)
    expect(promisedReturn('Pronto, o PR está aberto.')).toBeNull()
  })
})

describe('describing abilities is not a promise', () => {
  test('what the agent can do schedules nothing', () => {
    for (const text of [
      'Pesquiso na web, rodo comandos, marco rotinas ou aviso quando uma página mudar.',
      'Posso pesquisar, mexer em arquivos ou aviso quando o processo terminar.',
      'Consigo fazer isto:\n- pesquisar na web\n- aviso quando o link for chamado',
      'Se quiser, te aviso quando o relatório sair.',
      "I can run the tests and I'll get back to you once it finishes, if that helps.",
    ])
      expect(promisedReturn(text)).toBeNull()
  })

  test('a real promise still counts next to abilities', () => {
    expect(promisedReturn('Volto a conferir daqui a 10 minutos.')).toBe(10)
    expect(promisedReturn('Posso fazer mais coisas. Volto a conferir daqui a 10 minutos.')).toBe(10)
    expect(promisedReturn('Ainda não consigo abrir a página, te aviso quando voltar.')).toBe(30)
    expect(promisedReturn('Posso olhar isso, volto aqui daqui a 15 min.')).toBe(15)
    expect(promisedReturn('O que consigo dizer:\n- o build está rodando\n\nTe aviso quando terminar.')).toBe(
      30,
    )
  })

  test('an event or a condition nearby does not drop a real promise', () => {
    for (const text of [
      'Te aviso quando uma das duas execuções terminar.',
      'Retorno assim que um dos builds acabar.',
      'O deploy está rodando. Se quiser acompanhe pelo painel, e eu volto a conferir quando terminar.',
      'Vou conferir de novo quando a CI fechar, se precisar eu ajusto.',
      'Vou rodar os testes e, se você quiser, já abro o PR: te aviso quando terminar.',
    ])
      expect(promisedReturn(text)).toBe(30)
  })
})

describe('English texts', () => {
  test('greeting before the name and promise to come back', () => {
    const time = [{ id: 'lia', nome: 'Lia' }]
    expect(textMarked('hey lia all good?', time)).toEqual(['lia'])
    expect(promisedReturn("I'll check back in 5 minutes")).toBe(5)
    expect(promisedReturn("I'll get back to you once it finishes")).toBe(30)
    expect(promisedReturn('here is the answer')).toBeNull()
  })
})
