import { describe, expect, test } from 'bun:test'
import { Pet, reacaoDoToque, sementeDe } from './pet'

describe('Living Broto outside the browser', () => {
  test('seed: a number passes, text becomes the same hash as the Web Component', () => {
    expect(sementeDe(42)).toBe(42)
    expect(sementeDe('')).toBe(0)
    expect(sementeDe('0mxpmoq68whc9qa')).toBe(sementeDe('0mxpmoq68whc9qa'))
    expect(sementeDe('a')).not.toBe(sementeDe('b'))
  })

  test('successive taps: feliz, animado, piscadinha, gargalhada, bravo', () => {
    expect([1, 2, 3, 4, 5, 6, 9].map(reacaoDoToque)).toEqual([
      'heureux',
      'heureux',
      'excite',
      'piscadinha',
      'excite',
      'hilare',
      'colere',
    ])
    const p = new Pet()
    let r = ''
    for (let i = 0; i < 3; i++) r = p.toca(i * 0.3).reacao
    expect(r).toBe('excite')
    expect(p.toca(5).vezes).toBe(1)
  })

  test('catalog reaction, action and expression for a while; unknown id does not play', () => {
    const p = new Pet({ estado: 'idle', expressao: 'curieux', semente: 'agente' })
    expect(p.reage('olha-horizonte', 1)).toBe(true)
    expect(p.reage('respondeu', 1)).toBe(true)
    expect(p.pulo()).toBe(1)
    expect(p.pulo()).toBe(0)
    expect(p.reage('nao-existe', 1)).toBe(false)
  })

  test('petting: the finger going back and forth makes the Broto content', () => {
    const p = new Pet()
    expect(p.arrasta(0, 40, 0)).toBe(false)
    p.emCimaDe(true, 0)
    let contente = false
    for (let i = 0; i < 12 && !contente; i++) contente = p.arrasta(i % 2 ? 40 : 0, 40, 0.1 * i)
    expect(contente).toBe(true)
    p.aponta(1, 0)
    expect(p.amostra(1).corpo).not.toContain('NaN')
  })

  test('every frame is drawable: no NaN, with and without a hat', () => {
    for (const acessorio of ['nenhum', 'natal', 'bruxa']) {
      const p = new Pet({ estado: 'trabalhando', expressao: 'heureux', acessorio, olhar: 'direita' })
      p.reage('heureux', 0.5)
      for (let t = 0; t < 4; t += 0.37) {
        const q = p.amostra(t)
        expect(q.corpo).not.toContain('NaN')
        for (const o of q.olhos) expect(o.d + o.matriz).not.toContain('NaN')
        if (acessorio === 'nenhum') expect(q.acessorio).toBeNull()
        else expect(q.acessorio?.vistas.length).toBeGreaterThan(0)
      }
    }
  })
})
