import { describe, expect, test } from 'bun:test'
import { ATTEMPTS_BY_SNIPPET, failureDestination } from './snippetSend'

describe('meeting chunk that did not go through', () => {
  test('full disk pauses right away, without spending attempts', () => {
    expect(failureDestination(507, 1)).toBe('disco_cheio')
  })

  test('meeting that vanished or rejected format is discarded', () => {
    for (const s of [404, 409, 415]) expect(failureDestination(s, 1)).toBe('descarta')
  })

  test('network drop retries and, once attempts run out, keeps it', () => {
    expect(failureDestination(null, 1)).toBe('tenta_de_novo')
    expect(failureDestination(502, ATTEMPTS_BY_SNIPPET - 1)).toBe('tenta_de_novo')
    expect(failureDestination(null, ATTEMPTS_BY_SNIPPET)).toBe('guarda')
  })
})
