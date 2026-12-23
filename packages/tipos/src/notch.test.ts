import { describe, expect, test } from 'bun:test'
import { CORES_BROTO } from './aparencia'
import { CORES_AGENTE_NOTCH, leEntradaNotch, leSaidaNotch } from './notch'

const reacao = (texto: string) =>
  JSON.stringify({ v: 1, tipo: 'reacao', agente: 'Lia', reacao: 'entrega', texto })

describe('leitura do notch', () => {
  test('as cores do notch são as mesmas do Broto', () => {
    expect([...CORES_AGENTE_NOTCH].sort()).toEqual([...CORES_BROTO].sort())
  })

  test('texto com escape de terminal, tab ou DEL não passa', () => {
    expect(leEntradaNotch(reacao('ok')).ok).toBe(true)
    for (const c of ['\u001b[2J', 'a\tb', 'a\u007fb', 'a\rb'])
      expect(leEntradaNotch(reacao(c))).toEqual({ ok: false, motivo: 'invalida' })
    expect(leSaidaNotch(JSON.stringify({ v: 1, tipo: 'falar', n: 1, texto: '\u001b]0;x\u0007' })).ok).toBe(
      false,
    )
  })

  test('o tamanho do texto conta unidades UTF-16, como o Swift', () => {
    expect(leEntradaNotch(reacao('😀'.repeat(140))).ok).toBe(true)
    expect(leEntradaNotch(reacao(`${'😀'.repeat(140)}a`)).ok).toBe(false)
  })
})
