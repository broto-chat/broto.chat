import { describe, expect, test } from 'bun:test'
import { criaTradutor, registraTradutor } from './i18n'
import { catalogosDoTipos } from './textos'
import {
  FORMATO_TIME,
  lePacote,
  pacoteEmTrecho,
  regraParaCron,
  semSegredo,
  TRECHO_DA_PREVIA,
  textoDoMotivoDeFora,
  trocaMencoes,
} from './time'

/** Um pacote como o que outro gerenciador de agentes exporta, com nomes inventados. */
const bundle = {
  format: 'exemplo.bundle',
  version: 1,
  source: { app: 'exemplo', ref: 'org-1', name: 'Time de teste' },
  agents: [
    {
      key: 'a1',
      builtin: 'right_hand',
      name: 'Ana',
      handle: 'ana',
      role: 'Coordena',
      instructions: 'Hand PRs to @qa and security to @dev6. E-mail: ana@empresa.com.',
      model: 'auto',
      appearance: { color: 'sky', eyes: 'happy', accessory: 'crown' },
      skills: ['s1'],
    },
    {
      key: 'a2',
      name: 'Quirino',
      handle: 'qa',
      role: 'QA',
      instructions: '',
      model: null,
      appearance: {},
      skills: [],
    },
    {
      key: 'a3',
      name: 'Téo',
      handle: 'dev6',
      role: 'Segurança',
      instructions: 'x',
      model: null,
      appearance: {},
      skills: [],
    },
  ],
  skills: [
    { key: 's1', markdown: '---\nname: fluxo-de-pr\ndescription: Como abrir PR\n---\n# Fluxo\nPasso 1.' },
  ],
  channels: [
    { key: 'c1', name: 'tarefas', topic: 'Backlog com @qa', agents: [{ key: 'a1', autoReply: true }] },
  ],
  routines: [
    {
      key: 'r1',
      name: 'Bom dia',
      agent: 'a1',
      prompt: 'Resuma o dia e chame @qa',
      channel: null,
      trigger: {
        rule: {
          freq: 'daily',
          interval: 1,
          times: ['10:00'],
          byWeekday: ['MO', 'TU', 'WE', 'TH', 'FR'],
          timezone: 'America/Maceio',
        },
      },
    },
    {
      key: 'r2',
      name: 'Revisão',
      agent: 'a2',
      prompt: 'Veja PRs',
      channel: 'c1',
      trigger: { cron: '*/30 * * * *', timezone: 'UTC' },
      paused: true,
    },
    {
      key: 'r3',
      name: 'Quinzenal',
      agent: 'a1',
      prompt: 'x',
      channel: null,
      trigger: { rule: { freq: 'weekly', interval: 2, byWeekday: ['MO'] } },
    },
    {
      key: 'r4',
      name: 'Ao abrir PR',
      agent: 'a1',
      prompt: 'x',
      channel: null,
      trigger: { event: 'github.pr_opened' },
    },
  ],
  notes: [{ key: 'n1', agent: null, kind: 'fact', title: 'Concorrentes', content: 'Lista de referências.' }],
  todo: [{ kind: 'connection', label: 'GitHub', agents: ['a1'] }],
  leftOut: [{ kind: 'routine', label: 'Rebuild a cada merge', reason: 'event_trigger' }],
}

describe('readPackage', () => {
  test('a package from another manager becomes the format used here', () => {
    const r = lePacote(bundle)
    if (!r.ok) throw new Error(r.erro)
    expect(r.de).toBe('bundle')
    const p = r.pacote
    expect(p.formato).toBe(FORMATO_TIME)
    expect(p.origem).toEqual({ app: 'exemplo', ref: 'org-1', nome: 'Time de teste' })
  })

  test('agents: main, look and mentions swapped by name', () => {
    const r = lePacote(bundle)
    if (!r.ok) throw new Error(r.erro)
    const [ana] = r.pacote.agentes
    expect(ana).toMatchObject({
      chave: 'a1',
      nome: 'Ana',
      funcao: 'Coordena',
      principal: true,
      cor: 'bleu',
      expressao: 'heureux',
      habilidades: ['s1'],
    })
    // @qa e @dev6 eram apelidos de lá: aqui o colega se chama pelo nome
    expect(ana?.instrucoes).toBe('Hand PRs to @Quirino and security to @Téo. E-mail: ana@empresa.com.')
    expect(r.pacote.canais[0]).toEqual({
      chave: 'c1',
      nome: 'tarefas',
      descricao: 'Backlog com @Quirino',
      agentes: [{ chave: 'a1', sempre: true }],
    })
  })

  test('routines: a rule becomes cron, paused arrives off, what cron cannot write is left out', () => {
    const r = lePacote(bundle)
    if (!r.ok) throw new Error(r.erro)
    expect(r.pacote.rotinas.map((x) => [x.chave, x.quando, x.ativa, x.fuso])).toEqual([
      ['r1', '0 10 * * 1,2,3,4,5', true, 'America/Maceio'],
      ['r2', '*/30 * * * *', false, 'UTC'],
    ])
    expect(r.pacote.rotinas[0]?.instrucao).toBe('Resuma o dia e chame @Quirino')
    expect(r.pacote.deFora.map((d) => [d.rotulo, textoDoMotivoDeFora(d.motivo)])).toEqual([
      ['Quinzenal', 'a schedule this app does not repeat yet'],
      ['Ao abrir PR', 'a schedule this app does not repeat yet'],
      ['GitHub', 'connect in Settings, Apps'],
      ['Rebuild a cada merge', 'triggers on an event, which this app does not have yet'],
    ])
  })

  test('memory keeps title and content', () => {
    const r = lePacote(bundle)
    if (!r.ok) throw new Error(r.erro)
    expect(r.pacote.memorias).toEqual([
      { chave: 'n1', agente: null, titulo: 'Concorrentes', texto: 'Lista de referências.' },
    ])
  })

  test('the broto.chat own file comes back equal', () => {
    const r = lePacote(bundle)
    if (!r.ok) throw new Error(r.erro)
    const ida = JSON.parse(JSON.stringify(r.pacote))
    const volta = lePacote(ida)
    if (!volta.ok) throw new Error(volta.erro)
    expect(volta.de).toBe('broto')
    expect(volta.pacote).toEqual(r.pacote)
  })

  test('refuses what is not a team and an unknown version', () => {
    expect(lePacote(null).ok).toBe(false)
    expect(lePacote({ nome: 'x' }).ok).toBe(false)
    expect(lePacote({ ...bundle, version: 2 }).ok).toBe(false)
    expect(lePacote({ formato: FORMATO_TIME, versao: 9 }).ok).toBe(false)
  })
})

describe('ruleToCron', () => {
  test.each([
    [{ freq: 'daily', times: ['09:00', '14:00'] }, '0 9,14 * * *'],
    [{ freq: 'hourly', interval: 2 }, '0 */2 * * *'],
    [{ freq: 'weekly', byWeekday: ['MO', 'FR'], time: '08:30' }, '30 8 * * 1,5'],
    [{ freq: 'monthly', byMonthDay: [1], times: ['07:00'] }, '0 7 1 * *'],
    [{ freq: 'yearly', byMonth: [12], byMonthDay: [25] }, '0 9 25 12 *'],
  ])('%o vira %s', (regra, cron) => {
    expect(regraParaCron(regra)).toBe(cron)
  })

  test('what cron cannot write returns null', () => {
    expect(regraParaCron({ freq: 'daily', times: ['09:00', '14:30'] })).toBeNull()
    expect(regraParaCron({ freq: 'weekly', interval: 2 })).toBeNull()
    expect(regraParaCron({ freq: 'monthly', byWeekday: ['MO'], bySetPos: 1 })).toBeNull()
  })
})

describe('swapMentions', () => {
  const nomes = new Map([
    ['qa', 'Quirino'],
    ['dev6', 'Téo'],
  ])
  test('swaps only a whole mention, never an email, package or path', () => {
    expect(trocaMencoes('@qa, @dev6. @qa2 ana@qa.com @qa/core', nomes)).toBe(
      '@Quirino, @Téo. @qa2 ana@qa.com @qa/core',
    )
  })
})

test('withoutSecret hides what looks like a key', () => {
  expect(semSegredo('use token=abc123456 aqui')).toEqual({ texto: 'use token=[oculto] aqui', oculto: true })
  expect(semSegredo('nada aqui').oculto).toBe(false)
})

describe('packageInSnippet', () => {
  const longo = 'x'.repeat(5000)
  const pacote = {
    agentes: [{ chave: 'a', nome: 'A', funcao: 'f', instrucoes: longo, habilidades: [] }],
    habilidades: [{ chave: 'h', markdown: longo }],
    memorias: [{ chave: 'm', titulo: 'CLAUDE.md', texto: longo }],
    canais: [],
    rotinas: [],
    deFora: [],
  } as unknown as Parameters<typeof pacoteEmTrecho>[0]

  test('cuts instructions, skills and memories, and does not touch the original', () => {
    const t = pacoteEmTrecho(pacote)
    expect((t.agentes[0]?.instrucoes ?? '').length).toBeLessThanOrEqual(TRECHO_DA_PREVIA + 1)
    expect((t.habilidades[0]?.markdown ?? '').length).toBeLessThanOrEqual(TRECHO_DA_PREVIA + 1)
    expect(t.memorias[0]?.texto.endsWith('…')).toBe(true)
    expect(pacote.agentes[0]?.instrucoes.length).toBe(5000)
  })

  test('short text stays as it is', () => {
    const t = pacoteEmTrecho({ ...pacote, memorias: [{ chave: 'm', titulo: 't', texto: 'curto' }] } as never)
    expect(t.memorias[0]?.texto).toBe('curto')
  })
})

test('the reason for being left out comes in the screen language', () => {
  registraTradutor({
    ...criaTradutor<string>(catalogosDoTipos, 'pt-BR'),
    idioma: () => 'pt-BR',
  })
  try {
    expect(textoDoMotivoDeFora('teamExport.todo.connectApps')).toBe('conecte em Configurações, Apps')
    const r = lePacote({})
    expect(r.ok === false && r.erro).toBe('O arquivo não é um time exportado.')
  } finally {
    registraTradutor({ ...criaTradutor<string>(catalogosDoTipos, 'en'), idioma: () => 'en' })
  }
})
