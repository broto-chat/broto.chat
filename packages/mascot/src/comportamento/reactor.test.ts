import { describe, expect, test } from 'bun:test'
import { createReactor, type InfoReaction } from './reactor'
import { temperament } from './temperament'

const CAT: InfoReaction[] = [
  { id: 'olha-baixo', grupo: 'olhar', duracao: 1.8 },
  { id: 'comemora', grupo: 'plataforma', duracao: 2.2 },
  { id: 'saltita', grupo: 'corpo', duracao: 2.2 },
  { id: 'pulinho', grupo: 'corpo', duracao: 1.1 },
  { id: 'concorda', grupo: 'plataforma', duracao: 1.6 },
  { id: 'ops', grupo: 'plataforma', duracao: 1.9 },
  { id: 'segue-ponteiro', grupo: 'ponteiro', duracao: 4 },
  { id: 'varre-sala', grupo: 'olhar', duracao: 3.4 },
  { id: 'timido', grupo: 'emocao', duracao: 2.6 },
  { id: 'pensa-rapido', grupo: 'plataforma', duracao: 2 },
  { id: 'confere-lista', grupo: 'plataforma', duracao: 3.2 },
]

function build(extra = {}) {
  let t = 0
  const queues: { em: number; f: () => void }[] = []
  const r = createReactor({
    agora: () => t,
    aleatorio: () => 0.1,
    catalogo: () => CAT,
    movimentoReduzido: () => false,
    set: (f, ms) => {
      const x = { em: t + ms, f }
      queues.push(x)
      return x
    },
    clear: (h) => {
      const i = queues.indexOf(h as never)
      if (i >= 0) queues.splice(i, 1)
    },
    ...extra,
  })
  const advance = (ms: number) => {
    t += ms
    for (const x of [...queues])
      if (x.em <= t) {
        queues.splice(queues.indexOf(x), 1)
        x.f()
      }
  }
  const target = (expression = 'neutre') => {
    const touched: string[] = []
    const el = {} as object
    return {
      tocou: touched,
      el,
      a: { el, toca: (id: string) => touched.push(id), temperamento: () => temperament('ag', expression) },
    }
  }
  return { r, avanca: advance, alvo: target }
}

describe('reator', () => {
  test('event reaches every Broto of the agent; so plays on only one', () => {
    const { r, avanca, alvo } = build()
    const a = alvo()
    const b = alvo()
    r.registra('ag', a.a)
    r.registra('ag', b.a)
    r.reage('ag', 'ops')
    expect([a.tocou, b.tocou]).toEqual([['ops'], ['ops']])
    avanca(9000)
    r.reage('ag', 'ops', { so: b.el, prioridade: 'ponteiro' })
    expect([a.tocou.length, b.tocou.length]).toEqual([1, 2])
  })

  test('priority: idle and pointer do not interrupt an event that is still playing', () => {
    const { r, avanca, alvo } = build()
    const a = alvo()
    r.registra('ag', a.a)
    r.reage('ag', 'comemora', { prioridade: 'evento' })
    avanca(300)
    r.reage('ag', 'varre-sala', { prioridade: 'ocioso' })
    r.reage('ag', 'segue-ponteiro', { prioridade: 'ponteiro' })
    expect(a.tocou).toEqual(['comemora'])
    avanca(2500)
    r.reage('ag', 'varre-sala', { prioridade: 'ocioso' })
    expect(a.tocou).toEqual(['comemora', 'varre-sala'])
  })

  test('same reaction only every 8 s', () => {
    const { r, avanca, alvo } = build()
    const a = alvo()
    r.registra('ag', a.a)
    r.reage('ag', 'ops')
    avanca(5000)
    r.reage('ag', 'ops')
    expect(a.tocou.length).toBe(1)
    avanca(3100)
    r.reage('ag', 'ops')
    expect(a.tocou.length).toBe(2)
  })

  test('events within 1.5 s: the last one wins', () => {
    const { r, avanca, alvo } = build()
    const a = alvo()
    r.registra('ag', a.a)
    r.reage('ag', 'ops')
    avanca(300)
    r.reage('ag', 'concorda')
    avanca(300)
    r.reage('ag', 'olha-baixo')
    expect(a.tocou).toEqual(['ops'])
    avanca(1000)
    expect(a.tocou).toEqual(['ops', 'olha-baixo'])
  })

  test('a person reaction on send beats server events that arrive right after (#554)', () => {
    const { r, avanca, alvo } = build()
    const a = alvo()
    r.registra('ag', a.a)
    expect(r.reage('ag', 'timido', { daPessoa: true })).toBe(true)
    avanca(200)
    r.reage('ag', 'pensa-rapido')
    avanca(300)
    r.reage('ag', 'confere-lista')
    expect(a.tocou).toEqual(['timido'])
    avanca(1500)
    expect(a.tocou).toEqual(['timido'])
    // the praise plays through (2.6 s) and only then does the last event come in
    avanca(600)
    expect(a.tocou).toEqual(['timido', 'confere-lista'])
  })

  test('a person reaction does not wait for the window of an event that just played', () => {
    const { r, avanca, alvo } = build()
    const a = alvo()
    r.registra('ag', a.a)
    r.reage('ag', 'pensa-rapido')
    avanca(300)
    r.reage('ag', 'timido', { daPessoa: true })
    expect(a.tocou).toEqual(['pensa-rapido', 'timido'])
  })

  test('the temperament swap applies before playing', () => {
    const { r, alvo } = build()
    const a = alvo('excite')
    r.registra('ag', a.a)
    r.reage('ag', 'comemora')
    expect(a.tocou).toEqual(['saltita'])
  })

  test('old expression (outside the catalog) plays directly, without interval', () => {
    const { r, alvo } = build()
    const a = alvo()
    r.registra('ag', a.a)
    r.reage('ag', 'heureux')
    r.reage('ag', 'heureux')
    expect(a.tocou).toEqual(['heureux', 'heureux'])
  })

  test('reduced motion: no catalog gesture, only the engine breathing and blinking', () => {
    const { r, alvo, avanca } = build({ movimentoReduzido: () => true })
    const a = alvo()
    r.registra('ag', a.a)
    r.reage('ag', 'varre-sala', { prioridade: 'ocioso' })
    r.reage('ag', 'pulinho')
    r.reage('ag', 'ops')
    avanca(2000)
    r.reage('ag', 'olha-baixo')
    expect(a.tocou).toEqual([])
  })

  test('hidden tab: no gesture, and nothing is kept for later', () => {
    let visible = false
    const { r, alvo, avanca } = build({ abaVisivel: () => visible })
    const a = alvo()
    r.registra('ag', a.a)
    r.reage('ag', 'ops')
    visible = true
    avanca(2000)
    expect(a.tocou).toEqual([])
  })

  test('ultimoEvento keeps when the agent reacted to an event; leaving clears it', () => {
    const { r, alvo } = build()
    const a = alvo()
    const take = r.registra('ag', a.a)
    r.reage('ag', 'ops')
    expect(r.ultimoEvento('ag')).toBe(0)
    take()
    expect(r.reage('ag', 'ops')).toBe(false)
  })
})
