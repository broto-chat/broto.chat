import { describe, expect, test } from 'bun:test'
import { BROTO_COLORS } from './appearance'
import { NOTCH_AGENT_COLORS, readNotchInput, readNotchOutput } from './notch'

const reaction = (text: string) =>
  JSON.stringify({ v: 1, tipo: 'reacao', agente: 'Lia', reacao: 'entrega', texto: text })

describe('notch reading', () => {
  test('the notch colors are the same as Broto', () => {
    expect([...NOTCH_AGENT_COLORS].sort()).toEqual([...BROTO_COLORS].sort())
  })

  test('text with a terminal escape, tab or DEL does not pass', () => {
    expect(readNotchInput(reaction('ok')).ok).toBe(true)
    for (const c of ['\u001b[2J', 'a\tb', 'a\u007fb', 'a\rb'])
      expect(readNotchInput(reaction(c))).toEqual({ ok: false, motivo: 'invalida' })
    expect(readNotchOutput(JSON.stringify({ v: 1, tipo: 'falar', n: 1, texto: '\u001b]0;x\u0007' })).ok).toBe(
      false,
    )
  })

  test('text length counts UTF-16 units, like Swift', () => {
    expect(readNotchInput(reaction('😀'.repeat(140))).ok).toBe(true)
    expect(readNotchInput(reaction(`${'😀'.repeat(140)}a`)).ok).toBe(false)
  })
})
