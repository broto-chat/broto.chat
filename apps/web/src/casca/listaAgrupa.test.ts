import { describe, expect, test } from 'bun:test'
import type { Agente, Conversa, Setor } from '@broto/tipos'
import { agrupa, podeAgruparPorSetor, setorDoCanal } from './listaAgrupa'

const agente = (id: string, setorId: string | null) => ({ id, setorId }) as Agente
const canal = (id: string) => ({ id, tipo: 'canal' }) as Conversa
const setor = (id: string, nome: string, ordem: number) => ({ id, nome, ordem, cor: 'bleu' }) as Setor

const rui = agente('rui', 'eng')
const max = agente('max', 'prod')
const seiva = agente('seiva', null)
const agentes = [rui, max, seiva]
const prod = setor('prod', 'Produto', 2)
const eng = setor('eng', 'Engenharia', 1)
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
  test('todos os agentes do mesmo setor: o canal é desse setor', () => {
    expect(setorDoCanal(['rui'], agentes)).toBe('eng')
  })
  test('agentes de setores diferentes, sem setor ou nenhum agente: todo o time', () => {
    expect(setorDoCanal(['rui', 'max'], agentes)).toBeNull()
    expect(setorDoCanal(['seiva'], agentes)).toBeNull()
    expect(setorDoCanal([], agentes)).toBeNull()
  })
  test('agente fora do escopo da pessoa não conta', () => {
    expect(setorDoCanal(['rui', 'oculto'], agentes)).toBe('eng')
  })
})

describe('podeAgruparPorSetor', () => {
  test('vê agentes de dois setores ou mais: pode', () => {
    expect(podeAgruparPorSetor(setores, agentes)).toBe(true)
  })
  test('escopo de um setor só (ou só os seus agentes): não pode', () => {
    expect(podeAgruparPorSetor([eng], [rui])).toBe(false)
    expect(podeAgruparPorSetor(setores, [rui, seiva])).toBe(false)
  })
  test('sem setores ou com setor vazio: não pode', () => {
    expect(podeAgruparPorSetor([], agentes)).toBe(false)
    expect(podeAgruparPorSetor(setores, [seiva])).toBe(false)
  })
})

describe('agrupa', () => {
  test('por setor, na ordem dos setores, com o resto em Todo o time', () => {
    expect(chaves(agrupa(itens, 'setor', { setores, canais }))).toEqual([
      ['Engenharia', ['rui', 'review']],
      ['Produto', ['max']],
      ['Whole team', ['geral', 'seiva']],
    ])
  })
  test('setor sem nada na lista não aparece', () => {
    const gs = agrupa([{ chave: 'rui', agente: rui }], 'setor', { setores, canais })
    expect(gs.map((g) => g.nome)).toEqual(['Engenharia'])
  })
  test('agente de um setor que sumiu cai em Todo o time', () => {
    const gs = agrupa([{ chave: 'x', agente: agente('x', 'apagado') }], 'setor', { setores, canais })
    expect(gs.map((g) => g.nome)).toEqual(['Whole team'])
  })
  test('por tipo: agentes e canais, cada um na ordem de atividade', () => {
    expect(chaves(agrupa(itens, 'tipo', { setores, canais }))).toEqual([
      ['Agents', ['rui', 'max', 'seiva']],
      ['Channels', ['review', 'geral']],
    ])
  })
  test('por atividade: a lista corrida, sem cabeçalho', () => {
    expect(chaves(agrupa(itens, 'atividade', { setores, canais }))).toEqual([
      ['', ['rui', 'review', 'max', 'geral', 'seiva']],
    ])
    expect(agrupa([], 'atividade', { setores, canais })).toEqual([])
  })
})
