import { describe, expect, test } from 'bun:test'
import { BY_ACCESSORY_ID, measuresOf } from './engine/accessories'
import { apply, VB } from './engine/base'
import { Engine } from './engine/engine'

function thinking(hat: string, t: number) {
  const engine = new Engine('pensando')
  engine.setAccessory(hat)
  const board = engine.sample(t)
  return { board, bubbles: board.frente.filter((mark) => mark.k === 'ponto') }
}

function clearance(p: { x: number; y: number }, polygon: { x: number; y: number }[]) {
  let inside = false
  let nearest = Infinity
  polygon.forEach((b, i) => {
    const a = polygon[(i || polygon.length) - 1]!
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
    const vx = b.x - a.x
    const vy = b.y - a.y
    const u = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy || 1)))
    nearest = Math.min(nearest, Math.hypot(p.x - a.x - u * vx, p.y - a.y - u * vy))
  })
  return inside ? -nearest : nearest
}

describe('thinking bubbles with a hat', () => {
  test('the three bubbles stay off the hat and inside the frame', () => {
    const hats = [...BY_ACCESSORY_ID.keys()].filter((id) => measuresOf(id))
    expect(hats.length).toBeGreaterThan(0)
    for (const hat of hats) {
      for (let t = 0.5; t < 30; t += 0.1) {
        const { board, bubbles } = thinking(hat, t)
        const { m } = board.acessorio!
        const outline = measuresOf(hat)!.contorno.map(([x, y]) => apply(m, { x, y }))
        expect(bubbles).toHaveLength(3)
        for (const b of bubbles) {
          if (b.k !== 'ponto') continue
          const c = { x: b.cx + board.ancora.x, y: b.cy + board.ancora.y }
          expect(c.x + b.r).toBeLessThan(VB)
          expect(c.y - b.r).toBeGreaterThan(-VB)
          expect(clearance(c, outline) - b.r).toBeGreaterThan(2)
        }
      }
    }
  })

  test('without a hat the trail does not move', () => {
    const { bubbles } = thinking('nenhum', 2)
    expect(bubbles.map((b) => b.k === 'ponto' && [Math.round(b.cx), Math.round(b.cy)])).toEqual([
      [62, -98],
      [82, -118],
      [107, -136],
    ])
  })
})
