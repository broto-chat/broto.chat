import { describe, expect, test } from 'bun:test'
import type { ItemCaixa } from '@broto/tipos'
import { agrupaFalhas, ehSemConta } from './caixaAgrupa'

const falha = (chave: string, texto: string, em: number, titulo = 'Falhou'): ItemCaixa => ({
  chave,
  tipo: 'falha',
  titulo,
  texto,
  em,
  agenteId: null,
  autor: 'Ana',
  alvo: { tela: 'conversa', conversaId: chave },
  pendente: false,
})

describe('caixa: falhas repetidas', () => {
  test('duas "Falta a chave da Anthropic" viram uma, ×2, com o texto novo', () => {
    const r = agrupaFalhas([
      falha('a', 'Falta a chave da Anthropic. Cadastre em Configurações › Provedores.', 1),
      falha('b', 'Falta a chave da OpenAI. Cadastre em Configurações › Provedores.', 5),
    ])
    expect(r).toHaveLength(1)
    expect(r[0]?.vezes).toBe(2)
    expect(r[0]?.chaves).toEqual(['a', 'b'])
    expect(r[0]?.em).toBe(5)
    expect(r[0]?.titulo).toBe('No AI account connected.')
    expect(r[0]?.texto).toBe('Connect one so the agents can reply.')
    expect(r[0]?.semConta).toBe(true)
  })
  test('outras falhas só agrupam se forem idênticas', () => {
    const r = agrupaFalhas([falha('a', 'x', 1), falha('b', 'x', 2), falha('c', 'y', 3)])
    expect(r.map((i) => i.vezes)).toEqual([2, 1])
    expect(r[0]?.semConta).toBe(false)
  })
  test('itens que não são falha passam como vieram', () => {
    const m = { ...falha('m', 'Falta a chave da Anthropic', 1), tipo: 'mencao' as const }
    expect(ehSemConta(m)).toBe(false)
    expect(agrupaFalhas([m, m])).toHaveLength(2)
  })
})
