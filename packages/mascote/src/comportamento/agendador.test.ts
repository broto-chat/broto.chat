import { describe, expect, test } from 'bun:test'
import { type AlvoAgendado, comHora, criarAgendador, type EstadoBroto, type Relogio } from './agendador'
import { aleatorioDe, temperamento } from './temperamento'

function relogioFalso() {
  let agora = 0
  let seq = 0
  const fila = new Map<number, { em: number; f: () => void }>()
  const r: Relogio = {
    agora: () => agora,
    set: (f, ms) => {
      fila.set(++seq, { em: agora + ms, f })
      return seq
    },
    clear: (h) => {
      fila.delete(h as number)
    },
  }
  return {
    r,
    avanca(ms: number, passo = 50) {
      const fim = agora + ms
      while (agora < fim) {
        agora = Math.min(agora + passo, fim)
        for (const [k, v] of [...fila]) {
          if (v.em <= agora) {
            fila.delete(k)
            v.f()
          }
        }
      }
    },
  }
}

const LIVRE: EstadoBroto = {
  congelado: false,
  foraDaTela: false,
  tamanho: 40,
  ocupado: false,
  reacaoEventoEm: -1e9,
}

function monta(n: number, estado: () => EstadoBroto = () => LIVRE, extra = {}) {
  const c = relogioFalso()
  const rnd = aleatorioDe(11)
  const ag = criarAgendador({
    relogio: c.r,
    aleatorio: rnd,
    movimentoReduzido: () => false,
    abaVisivel: () => true,
    hora: () => 14,
    ...extra,
  })
  const gestos: { quem: number; id: string; em: number }[] = []
  let maxJuntos = 0
  for (let i = 0; i < n; i++) {
    const alvo: AlvoAgendado = {
      temperamento: () => temperamento(`agente-${i}`, 'curieux'),
      estado,
      gesto: (id) => {
        gestos.push({ quem: i, id, em: c.r.agora() })
        maxJuntos = Math.max(maxJuntos, ag.juntos())
      },
    }
    ag.registra(alvo)
  }
  return { c, ag, gestos, maxJuntos: () => maxJuntos }
}

describe('agendador', () => {
  test('12 Brotos: never more than 2 together and all end up reacting', () => {
    const m = monta(12)
    m.c.avanca(120000)
    expect(m.maxJuntos()).toBeLessThanOrEqual(2)
    expect(new Set(m.gestos.map((g) => g.quem)).size).toBe(12)
  })

  test('first gestures spread out, none after 6 s + wait', () => {
    const m = monta(12)
    m.c.avanca(6000)
    const primeiros = m.gestos.map((g) => g.em)
    expect(primeiros.length).toBeGreaterThan(0)
    expect(new Set(primeiros).size).toBeGreaterThan(1)
  })

  test.each([
    ['congelado', { ...LIVRE, congelado: true }],
    ['fora da tela', { ...LIVRE, foraDaTela: true }],
    ['pequeno', { ...LIVRE, tamanho: 20 }],
  ])('does not react %s', (_n, e) => {
    const m = monta(12, () => e)
    m.c.avanca(60000)
    expect(m.gestos.length).toBe(0)
  })

  test('busy: only carregando, every 20 to 40 s', () => {
    const m = monta(1, () => ({ ...LIVRE, ocupado: true }))
    m.c.avanca(130000)
    expect(m.gestos.length).toBeGreaterThan(0)
    expect(m.gestos.length).toBeLessThanOrEqual(5)
    for (const g of m.gestos) expect(g.id).toBe('carregando')
  })

  test('waiting for the ok: only espera-resposta, from time to time', () => {
    const m = monta(1, () => ({ ...LIVRE, esperando: true }))
    m.c.avanca(130000)
    expect(m.gestos.length).toBeGreaterThan(0)
    expect(m.gestos.length).toBeLessThanOrEqual(5)
    for (const g of m.gestos) expect(g.id).toBe('espera-resposta')
  })

  test('sleeping: only cochila, rarely', () => {
    const m = monta(1, () => ({ ...LIVRE, dormindo: true }))
    m.c.avanca(300000)
    expect(m.gestos.length).toBeLessThanOrEqual(5)
    for (const g of m.gestos) expect(g.id).toBe('cochila')
  })

  test('time: late at night boceja and cochila gain weight', () => {
    const t = temperamento('h', 'curieux')
    expect(comHora(t, 3).ociosas.cochila).toBeGreaterThan(0)
    expect(comHora(t, 14).ociosas.cochila).toBeUndefined()
  })

  test('does not react with reduced motion or with the tab hidden', () => {
    const a = monta(6, () => LIVRE, { movimentoReduzido: () => true })
    a.c.avanca(60000)
    expect(a.gestos.length).toBe(0)
    const b = monta(6, () => LIVRE, { abaVisivel: () => false })
    b.c.avanca(60000)
    expect(b.gestos.length).toBe(0)
  })

  test('does not react right after an event reaction', () => {
    const recente = monta(4, () => ({ ...LIVRE, reacaoEventoEm: 1e12 }))
    recente.c.avanca(5000)
    expect(recente.gestos.length).toBe(0)
  })

  test('removing the registration stops the gestures', () => {
    const c = relogioFalso()
    const ag = criarAgendador({
      relogio: c.r,
      aleatorio: aleatorioDe(1),
      movimentoReduzido: () => false,
      abaVisivel: () => true,
      hora: () => 12,
    })
    let n = 0
    const tira = ag.registra({
      temperamento: () => temperamento('z', 'neutre'),
      estado: () => LIVRE,
      gesto: () => n++,
    })
    tira()
    c.avanca(60000)
    expect(n).toBe(0)
    expect(ag.tamanho()).toBe(0)
  })
})
