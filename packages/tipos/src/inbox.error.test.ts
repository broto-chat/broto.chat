import { describe, expect, test } from 'bun:test'
import { readableError } from './inbox'
import { useLanguageInTests } from './testLanguage'

useLanguageInTests('pt-BR')

const bia = `Claude Code saiu com 1: ${JSON.stringify({
  type: 'result',
  is_error: true,
  duration_api_ms: 0,
  session_id: 'abc-segredo',
  result: 'Credit balance is too low',
  usage: { input_tokens: 0 },
})}`

describe('readableError', () => {
  test('the Bia example becomes a short sentence without JSON', () => {
    const t = readableError(bia)
    expect(t).toContain('crédito')
    expect(t).not.toMatch(/duration_api_ms|session_id|usage|\{/)
  })
  test('raw output with no known cause becomes a generic message', () => {
    expect(readableError('Codex saiu com 2: {"x":1}')).toContain('falhou')
  })
  test('a normal message passes unchanged', () => {
    expect(readableError('agente ou workspace não existe mais')).toBe('agente ou workspace não existe mais')
  })
  test('a provider error with a key or an address with a password does not carry the secret to the screen', () => {
    const t = readableError(
      'fetch falhou em https://usuario:s3nh4Forte@api.exemplo.com com Authorization: Bearer sk-ant-abcdefghijklmnop1234',
    )
    expect(t).not.toContain('s3nh4Forte')
    expect(t).not.toContain('sk-ant-abcdefghijklmnop1234')
    expect(t).toContain('[oculto]')
  })
})
