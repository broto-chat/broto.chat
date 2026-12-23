import { describe, expect, test } from 'bun:test'
import { destinoDaFalha, TENTATIVAS_POR_TRECHO } from './envioDeTrechos'

describe('meeting chunk that did not go through', () => {
  test('full disk pauses right away, without spending attempts', () => {
    expect(destinoDaFalha(507, 1)).toBe('disco_cheio')
  })

  test('meeting that vanished or rejected format is discarded', () => {
    for (const s of [404, 409, 415]) expect(destinoDaFalha(s, 1)).toBe('descarta')
  })

  test('network drop retries and, once attempts run out, keeps it', () => {
    expect(destinoDaFalha(null, 1)).toBe('tenta_de_novo')
    expect(destinoDaFalha(502, TENTATIVAS_POR_TRECHO - 1)).toBe('tenta_de_novo')
    expect(destinoDaFalha(null, TENTATIVAS_POR_TRECHO)).toBe('guarda')
  })
})
