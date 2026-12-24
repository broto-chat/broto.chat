import { describe, expect, test } from 'bun:test'
import { classifyFailure } from './providerFailure'

const T = 1_000_000

describe('classifyFailure', () => {
  test('429 with retry-after in seconds', () => {
    const r = classifyFailure({ status: 429, cabecalhos: { 'Retry-After': '120' } }, T)
    expect(r).toEqual({ tipo: 'limite', pausadaAteMs: T + 120_000, valeTrocarParaReserva: true })
  })
  test('429 without the header uses the default pause', () => {
    expect(classifyFailure({ status: 429 }, T).pausadaAteMs).toBe(T + 300_000)
  })
  test('absurd retry-after is capped at 24 h', () => {
    expect(classifyFailure({ status: 429, cabecalhos: { 'retry-after': '99999999' } }, T).pausadaAteMs).toBe(
      T + 86_400_000,
    )
  })
  test('402 and balance message become sem_credito', () => {
    expect(classifyFailure({ status: 402 }, T).tipo).toBe('sem_credito')
    expect(classifyFailure({ status: 400, mensagem: 'Your credit balance is too low' }, T).tipo).toBe(
      'sem_credito',
    )
  })
  test('401 is auth; 503 is transient and does not switch', () => {
    expect(classifyFailure({ status: 401 }, T).tipo).toBe('auth')
    expect(classifyFailure({ status: 503 }, T)).toEqual({
      tipo: 'transitoria',
      pausadaAteMs: null,
      valeTrocarParaReserva: false,
    })
  })
  test('the rest is other', () => {
    expect(classifyFailure({ status: 400, mensagem: 'bad json' }, T).tipo).toBe('outra')
  })
  test('never returns the provider message text', () => {
    const r = classifyFailure({ status: 401, mensagem: 'chave sk-ant-123 de ana@x.co recusada' }, T)
    expect(Object.keys(r).sort()).toEqual(['pausadaAteMs', 'tipo', 'valeTrocarParaReserva'])
    expect(JSON.stringify(r)).not.toContain('sk-ant')
    expect(JSON.stringify(r)).not.toContain('ana@x.co')
  })
})
