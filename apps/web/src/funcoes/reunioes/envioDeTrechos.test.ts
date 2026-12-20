import { describe, expect, test } from 'bun:test'
import { destinoDaFalha, TENTATIVAS_POR_TRECHO } from './envioDeTrechos'

describe('trecho de reunião que não foi', () => {
  test('disco cheio pausa na hora, sem gastar as tentativas', () => {
    expect(destinoDaFalha(507, 1)).toBe('disco_cheio')
  })

  test('reunião que sumiu ou formato recusado descarta', () => {
    for (const s of [404, 409, 415]) expect(destinoDaFalha(s, 1)).toBe('descarta')
  })

  test('queda de rede tenta de novo e, esgotadas as tentativas, guarda', () => {
    expect(destinoDaFalha(null, 1)).toBe('tenta_de_novo')
    expect(destinoDaFalha(502, TENTATIVAS_POR_TRECHO - 1)).toBe('tenta_de_novo')
    expect(destinoDaFalha(null, TENTATIVAS_POR_TRECHO)).toBe('guarda')
  })
})
