import { describe, expect, test } from 'bun:test'
import { criarOrcamento, escolheVivos, type PedidoDeVida } from './orcamentoBroto'

const p = (o: Partial<PedidoDeVida> = {}): PedidoDeVida => ({
  visivel: true,
  interativo: false,
  reagindo: false,
  ocupado: false,
  tamanho: 28,
  ...o,
})

describe('live Brotos budget', () => {
  test('off-screen does not live; what the person touches, reacts or works comes before the largest', () => {
    const m = new Map<string, PedidoDeVida>([
      ['fora', p({ visivel: false, interativo: true })],
      ['grande', p({ tamanho: 52 })],
      ['trabalha', p({ ocupado: true, tamanho: 18 })],
      ['reage', p({ reagindo: true })],
      ['toca', p({ interativo: true, tamanho: 40 })],
    ])
    expect([...escolheVivos(m, 3)]).toEqual(['toca', 'reage', 'trabalha'])
  })

  test('a tie goes to whoever was already alive (without swapping on every notice)', () => {
    const m = new Map([
      ['a', p()],
      ['b', p()],
    ])
    expect([...escolheVivos(m, 1, new Set(['b']))]).toEqual(['b'])
  })

  test('notifies only whoever gained or lost the turn', () => {
    const o = criarOrcamento(1)
    const avisos: string[] = []
    const a = o.entra(p({ tamanho: 30 }), (v) => avisos.push(`a:${v}`))
    o.recalcula()
    const b = o.entra(p({ tamanho: 20 }), (v) => avisos.push(`b:${v}`))
    o.recalcula()
    expect(avisos).toEqual(['a:true'])
    b.muda({ ocupado: true })
    o.recalcula()
    expect(avisos.slice(1).sort()).toEqual(['a:false', 'b:true'])
    b.sai()
    o.recalcula()
    expect(avisos.at(-1)).toBe('a:true')
    expect(a.vivo()).toBe(true)
  })
})
