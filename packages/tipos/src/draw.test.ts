import { describe, expect, test } from 'bun:test'
import { CHAPEUS_BROTO, CORES_BROTO, EXPRESSOES_AUTOMATICAS, sorteiaBroto } from './aparencia'
import { NOMES_DE_AGENTE, problemaDoNome, sugereNomes } from './index'

/** Gerador com semente, para o teste ser sempre igual. */
const semente = (s: number) => () => {
  s = (s * 1664525 + 1013904223) % 4294967296
  return s / 4294967296
}

describe('drawn Broto', () => {
  test('free name, least used color, valid hat and face', () => {
    const usados = CORES_BROTO.slice(1).map((cor, i) => ({
      nome: NOMES_DE_AGENTE[i] as string,
      cor,
      chapeu: 'nenhum',
      expressao: 'neutre',
    }))
    const s = sorteiaBroto(usados, semente(7))
    expect(usados.map((u) => u.nome)).not.toContain(s.nome)
    expect(s.cor).toBe(CORES_BROTO[0])
    expect(CHAPEUS_BROTO).toContain(s.chapeu)
    expect(EXPRESSOES_AUTOMATICAS as readonly string[]).toContain(s.expressao)
  })
  test('different draws give different Brotos, and sometimes no hat', () => {
    const r = semente(42)
    const vistos = Array.from({ length: 60 }, () => sorteiaBroto([], r, 5))
    expect(new Set(vistos.map((v) => v.nome)).size).toBeGreaterThan(20)
    expect(new Set(vistos.map((v) => v.chapeu))).toEqual(new Set(CHAPEUS_BROTO))
  })
  test('in December the beanie shows up more', () => {
    const conta = (mes: number) => {
      const r = semente(3)
      return Array.from({ length: 400 }, () => sorteiaBroto([], r, mes)).filter((v) => v.chapeu === 'natal')
        .length
    }
    expect(conta(11)).toBeGreaterThan(conta(5) * 2)
  })
  test('suggested names: without the used ones; without random, in order', () => {
    expect(sugereNomes(['Seiva'], 2)).toEqual(['Tutu', 'Max'])
    expect(sugereNomes([], 5, semente(1))).not.toEqual(sugereNomes([], 5))
    expect(new Set(NOMES_DE_AGENTE).size).toBe(NOMES_DE_AGENTE.length)
    for (const n of NOMES_DE_AGENTE) expect(problemaDoNome(n)).toBeNull()
  })
})
