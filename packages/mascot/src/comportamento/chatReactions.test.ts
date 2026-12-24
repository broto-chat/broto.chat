import { describe, expect, test } from 'bun:test'
import {
  createTyping,
  hasLaugh,
  hasPraise,
  OPEN_EYES_MS,
  sendReaction,
  sendWithGesture,
} from './chatReactions'

function clock() {
  let now = 0
  let n = 0
  const timers = new Map<number, { em: number; f: () => void }>()
  return {
    set: (f: () => void, ms: number) => {
      timers.set(++n, { em: now + ms, f })
      return n
    },
    clear: (h: unknown) => void timers.delete(h as number),
    avanca(ms: number) {
      const end = now + ms
      for (;;) {
        const next = [...timers.entries()].filter(([, t]) => t.em <= end).sort((a, b) => a[1].em - b[1].em)[0]
        if (!next) break
        timers.delete(next[0])
        now = next[1].em
        next[1].f()
      }
      now = end
    },
  }
}

describe('typing', () => {
  test('40 keys in 5 s give 2 reactions', () => {
    const r = clock()
    const seen: string[] = []
    const d = createTyping({ reage: (x) => seen.push(x), set: r.set, clear: r.clear })
    for (let i = 0; i < 40; i++) {
      d.tecla()
      r.avanca(125)
    }
    r.avanca(3000)
    expect(seen).toEqual(['acompanha-digitacao', 'acompanha-digitacao'])
  })
  test('stops 1.5 s after the last key and reacts again on the next', () => {
    const r = clock()
    const seen: string[] = []
    const d = createTyping({ reage: (x) => seen.push(x), set: r.set, clear: r.clear })
    d.tecla()
    r.avanca(10000)
    expect(seen.length).toBe(1)
    d.tecla()
    expect(seen.length).toBe(2)
  })
})

describe('laughter and praise', () => {
  test('laughter', () => {
    for (const t of ['kkkk', 'haha', 'hahaha ótimo', '😂', 'foi 🤣 demais', 'rsrs'])
      expect(hasLaugh(t)).toBe(true)
    for (const t of ['kk', 'bahamas', 'tarefa concluída']) expect(hasLaugh(t)).toBe(false)
  })
  test('praise', () => {
    for (const t of [
      'Obrigado!',
      'obrigada',
      'valeu',
      'ótimo trabalho',
      'otimo trabalho',
      'Thanks!',
      'great job',
      '👏',
    ])
      expect(hasPraise(t)).toBe(true)
    expect(hasPraise('do this')).toBe(false)
  })
  test('which reaction on send', () => {
    expect(sendReaction('kkk valeu')).toBe('ri')
    expect(sendReaction('valeu')).toBe('timido')
    expect(sendReaction('valeu', 'fier')).toBe('orgulhoso')
    expect(sendReaction('a'.repeat(401))).toBe('ouve-atento')
    expect(sendReaction('oi')).toBe('le-mensagem')
  })
})

describe('waking up and sending (#579)', () => {
  test('sleeping: acompanhar waits for the eyes to open', () => {
    const r = clock()
    const seen: string[] = []
    const d = createTyping({ reage: (x) => seen.push(x), acorda: () => true, set: r.set, clear: r.clear })
    d.tecla()
    expect(seen).toEqual([])
    r.avanca(OPEN_EYES_MS)
    expect(seen).toEqual(['acompanha-digitacao'])
  })
  test('stop (field unmounted) cancels the acompanhar that was waiting for the eyes to open', () => {
    const r = clock()
    const seen: string[] = []
    const d = createTyping({ reage: (x) => seen.push(x), acorda: () => true, set: r.set, clear: r.clear })
    d.tecla()
    d.para()
    r.avanca(10000)
    expect(seen).toEqual([])
  })
  test('send that works: only the send gesture', async () => {
    const seen: string[] = []
    await sendWithGesture(
      'valeu',
      async () => {},
      (x) => seen.push(x),
    )
    expect(seen).toEqual(['timido'])
  })
  test('send that fails: the Broto does ops and the error goes on', async () => {
    const seen: string[] = []
    const failure = sendWithGesture(
      'kkk',
      async () => {
        throw new Error('sem rede')
      },
      (x) => seen.push(x),
    )
    await expect(failure).rejects.toThrow('sem rede')
    expect(seen).toEqual(['ri', 'ops'])
  })
})
