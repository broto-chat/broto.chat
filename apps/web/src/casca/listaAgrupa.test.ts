import { describe, expect, test } from 'bun:test'
import type { Agent, Conversation, Department } from '@broto/tipos'
import { agrupa, podeAgruparPorSetor, setorDoCanal } from './listaAgrupa'

const agente = (id: string, setorId: string | null) => ({ id, setorId }) as Agent
const canal = (id: string) => ({ id, tipo: 'channel' }) as Conversation
const setor = (id: string, nome: string, ordem: number) => ({ id, nome, ordem, cor: 'bleu' }) as Department

const rui = agente('rui', 'eng')
const max = agente('max', 'prod')
const seiva = agente('seiva', null)
const agentes = [rui, max, seiva]
const prod = setor('prod', 'Product', 2)
const eng = setor('eng', 'Engineering', 1)
const setores = [prod, eng]
const itens = [
  { chave: 'rui', agente: rui },
  { chave: 'review', conversa: canal('review') },
  { chave: 'max', agente: max },
  { chave: 'geral', conversa: canal('geral') },
  { chave: 'seiva', agente: seiva },
]
const canais = new Map([
  ['review', 'eng'],
  ['geral', null],
])
const chaves = (gs: ReturnType<typeof agrupa>) => gs.map((g) => [g.nome, g.itens.map((i) => i.chave)])

describe('setorDoCanal', () => {
  test('all agents in the same department: the channel belongs to that department', () => {
    expect(setorDoCanal(['rui'], agentes)).toBe('eng')
  })
  test('agents in different departments, without a department or no agent: whole team', () => {
    expect(setorDoCanal(['rui', 'max'], agentes)).toBeNull()
    expect(setorDoCanal(['seiva'], agentes)).toBeNull()
    expect(setorDoCanal([], agentes)).toBeNull()
  })
  test('an agent outside the person scope does not count', () => {
    expect(setorDoCanal(['rui', 'oculto'], agentes)).toBe('eng')
  })
})

describe('podeAgruparPorSetor', () => {
  test('sees agents from two or more departments: can', () => {
    expect(podeAgruparPorSetor(setores, agentes)).toBe(true)
  })
  test('scope of a single department (or only its agents): cannot', () => {
    expect(podeAgruparPorSetor([eng], [rui])).toBe(false)
    expect(podeAgruparPorSetor(setores, [rui, seiva])).toBe(false)
  })
  test('no departments or with an empty department: cannot', () => {
    expect(podeAgruparPorSetor([], agentes)).toBe(false)
    expect(podeAgruparPorSetor(setores, [seiva])).toBe(false)
  })
})

describe('agrupa', () => {
  test('by department, in department order, with the rest in Whole team', () => {
    expect(chaves(agrupa(itens, 'setor', { setores, canais }))).toEqual([
      ['Engineering', ['rui', 'review']],
      ['Product', ['max']],
      ['Whole team', ['geral', 'seiva']],
    ])
  })
  test('a department with nothing in the list does not show', () => {
    const gs = agrupa([{ chave: 'rui', agente: rui }], 'setor', { setores, canais })
    expect(gs.map((g) => g.nome)).toEqual(['Engineering'])
  })
  test('an agent from a department that vanished falls into Whole team', () => {
    const gs = agrupa([{ chave: 'x', agente: agente('x', 'apagado') }], 'setor', { setores, canais })
    expect(gs.map((g) => g.nome)).toEqual(['Whole team'])
  })
  test('by type: agents and channels, each in activity order', () => {
    expect(chaves(agrupa(itens, 'tipo', { setores, canais }))).toEqual([
      ['Agents', ['rui', 'max', 'seiva']],
      ['Channels', ['review', 'geral']],
    ])
  })
  test('by activity: the flat list, without a header', () => {
    expect(chaves(agrupa(itens, 'atividade', { setores, canais }))).toEqual([
      ['', ['rui', 'review', 'max', 'geral', 'seiva']],
    ])
    expect(agrupa([], 'atividade', { setores, canais })).toEqual([])
  })
})
