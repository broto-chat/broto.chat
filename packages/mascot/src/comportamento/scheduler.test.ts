import { describe, expect, test } from 'bun:test'
import { type BrotoState, type Clock, createScheduler, type ScheduledTarget, withHour } from './scheduler'
import { randomOf, temperament } from './temperament'

function fakeClock() {
  let now = 0
  let seq = 0
  const queue = new Map<number, { em: number; f: () => void }>()
  const r: Clock = {
    agora: () => now,
    set: (f, ms) => {
      queue.set(++seq, { em: now + ms, f })
      return seq
    },
    clear: (h) => {
      queue.delete(h as number)
    },
  }
  return {
    r,
    avanca(ms: number, step = 50) {
      const end = now + ms
      while (now < end) {
        now = Math.min(now + step, end)
        for (const [k, v] of [...queue]) {
          if (v.em <= now) {
            queue.delete(k)
            v.f()
          }
        }
      }
    },
  }
}

const FREE: BrotoState = {
  congelado: false,
  foraDaTela: false,
  tamanho: 40,
  ocupado: false,
  reacaoEventoEm: -1e9,
}

function build(n: number, state: () => BrotoState = () => FREE, extra = {}) {
  const c = fakeClock()
  const rnd = randomOf(11)
  const agentEntry = createScheduler({
    relogio: c.r,
    aleatorio: rnd,
    movimentoReduzido: () => false,
    abaVisivel: () => true,
    hora: () => 14,
    ...extra,
  })
  const gestures: { quem: number; id: string; em: number }[] = []
  let maxTogether = 0
  for (let i = 0; i < n; i++) {
    const target: ScheduledTarget = {
      temperamento: () => temperament(`agente-${i}`, 'curieux'),
      estado: state,
      gesto: (id) => {
        gestures.push({ quem: i, id, em: c.r.agora() })
        maxTogether = Math.max(maxTogether, agentEntry.juntos())
      },
    }
    agentEntry.registra(target)
  }
  return { c, ag: agentEntry, gestos: gestures, maxJuntos: () => maxTogether }
}

describe('agendador', () => {
  test('12 Brotos: never more than 2 together and all end up reacting', () => {
    const m = build(12)
    m.c.avanca(120000)
    expect(m.maxJuntos()).toBeLessThanOrEqual(2)
    expect(new Set(m.gestos.map((g) => g.quem)).size).toBe(12)
  })

  test('first gestures spread out, none after 6 s + wait', () => {
    const m = build(12)
    m.c.avanca(6000)
    const first = m.gestos.map((g) => g.em)
    expect(first.length).toBeGreaterThan(0)
    expect(new Set(first).size).toBeGreaterThan(1)
  })

  test.each([
    ['congelado', { ...FREE, congelado: true }],
    ['fora da tela', { ...FREE, foraDaTela: true }],
    ['pequeno', { ...FREE, tamanho: 20 }],
  ])('does not react %s', (_n, e) => {
    const m = build(12, () => e)
    m.c.avanca(60000)
    expect(m.gestos.length).toBe(0)
  })

  test('busy: only carregando, every 20 to 40 s', () => {
    const m = build(1, () => ({ ...FREE, ocupado: true }))
    m.c.avanca(130000)
    expect(m.gestos.length).toBeGreaterThan(0)
    expect(m.gestos.length).toBeLessThanOrEqual(5)
    for (const g of m.gestos) expect(g.id).toBe('carregando')
  })

  test('waiting for the ok: only espera-resposta, from time to time', () => {
    const m = build(1, () => ({ ...FREE, esperando: true }))
    m.c.avanca(130000)
    expect(m.gestos.length).toBeGreaterThan(0)
    expect(m.gestos.length).toBeLessThanOrEqual(5)
    for (const g of m.gestos) expect(g.id).toBe('espera-resposta')
  })

  test('sleeping: only cochila, rarely', () => {
    const m = build(1, () => ({ ...FREE, dormindo: true }))
    m.c.avanca(300000)
    expect(m.gestos.length).toBeLessThanOrEqual(5)
    for (const g of m.gestos) expect(g.id).toBe('cochila')
  })

  test('time: late at night boceja and cochila gain weight', () => {
    const t = temperament('h', 'curieux')
    expect(withHour(t, 3).ociosas.cochila).toBeGreaterThan(0)
    expect(withHour(t, 14).ociosas.cochila).toBeUndefined()
  })

  test('does not react with reduced motion or with the tab hidden', () => {
    const a = build(6, () => FREE, { movimentoReduzido: () => true })
    a.c.avanca(60000)
    expect(a.gestos.length).toBe(0)
    const b = build(6, () => FREE, { abaVisivel: () => false })
    b.c.avanca(60000)
    expect(b.gestos.length).toBe(0)
  })

  test('does not react right after an event reaction', () => {
    const recent = build(4, () => ({ ...FREE, reacaoEventoEm: 1e12 }))
    recent.c.avanca(5000)
    expect(recent.gestos.length).toBe(0)
  })

  test('removing the registration stops the gestures', () => {
    const c = fakeClock()
    const agentEntry = createScheduler({
      relogio: c.r,
      aleatorio: randomOf(1),
      movimentoReduzido: () => false,
      abaVisivel: () => true,
      hora: () => 12,
    })
    let n = 0
    const take = agentEntry.registra({
      temperamento: () => temperament('z', 'neutre'),
      estado: () => FREE,
      gesto: () => n++,
    })
    take()
    c.avanca(60000)
    expect(n).toBe(0)
    expect(agentEntry.tamanho()).toBe(0)
  })
})
