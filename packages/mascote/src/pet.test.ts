import { describe, expect, test } from 'bun:test'
import { Pet, seedOf, touchReaction } from './pet'

describe('Living Broto outside the browser', () => {
  test('seed: a number passes, text becomes the same hash as the Web Component', () => {
    expect(seedOf(42)).toBe(42)
    expect(seedOf('')).toBe(0)
    expect(seedOf('0mxpmoq68whc9qa')).toBe(seedOf('0mxpmoq68whc9qa'))
    expect(seedOf('a')).not.toBe(seedOf('b'))
  })

  test('successive taps: feliz, animado, piscadinha, gargalhada, bravo', () => {
    expect([1, 2, 3, 4, 5, 6, 9].map(touchReaction)).toEqual([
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
    for (let i = 0; i < 3; i++) r = p.touch(i * 0.3).reacao
    expect(r).toBe('excite')
    expect(p.touch(5).vezes).toBe(1)
  })

  test('catalog reaction, action and expression for a while; unknown id does not play', () => {
    const p = new Pet({ estado: 'idle', expressao: 'curieux', semente: 'agente' })
    expect(p.react('olha-horizonte', 1)).toBe(true)
    expect(p.react('respondeu', 1)).toBe(true)
    expect(p.hop()).toBe(1)
    expect(p.hop()).toBe(0)
    expect(p.react('nao-existe', 1)).toBe(false)
  })

  test('petting: the finger going back and forth makes the Broto content', () => {
    const p = new Pet()
    expect(p.drag(0, 40, 0)).toBe(false)
    p.inUpOf(true, 0)
    let content = false
    for (let i = 0; i < 12 && !content; i++) content = p.drag(i % 2 ? 40 : 0, 40, 0.1 * i)
    expect(content).toBe(true)
    p.point(1, 0)
    expect(p.sample(1).corpo).not.toContain('NaN')
  })

  test('every frame is drawable: no NaN, with and without a hat', () => {
    for (const accessory of ['nenhum', 'natal', 'bruxa']) {
      const p = new Pet({
        estado: 'trabalhando',
        expressao: 'heureux',
        acessorio: accessory,
        olhar: 'direita',
      })
      p.react('heureux', 0.5)
      for (let t = 0; t < 4; t += 0.37) {
        const q = p.sample(t)
        expect(q.corpo).not.toContain('NaN')
        for (const o of q.olhos) expect(o.d + o.matriz).not.toContain('NaN')
        if (accessory === 'nenhum') expect(q.acessorio).toBeNull()
        else expect(q.acessorio?.vistas.length).toBeGreaterThan(0)
      }
    }
  })
})
