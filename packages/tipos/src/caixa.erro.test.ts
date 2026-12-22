import { describe, expect, test } from 'bun:test'
import { erroLegivel } from './caixa'
import { usaIdiomaNosTestes } from './idiomaNosTestes'

usaIdiomaNosTestes('pt-BR')

const bia = `Claude Code saiu com 1: ${JSON.stringify({
  type: 'result',
  is_error: true,
  duration_api_ms: 0,
  session_id: 'abc-segredo',
  result: 'Credit balance is too low',
  usage: { input_tokens: 0 },
})}`

describe('erroLegivel', () => {
  test('o exemplo da Bia vira frase curta sem JSON', () => {
    const t = erroLegivel(bia)
    expect(t).toContain('crédito')
    expect(t).not.toMatch(/duration_api_ms|session_id|usage|\{/)
  })
  test('saída crua sem causa conhecida vira mensagem genérica', () => {
    expect(erroLegivel('Codex saiu com 2: {"x":1}')).toContain('falhou')
  })
  test('mensagem normal passa igual', () => {
    expect(erroLegivel('agente ou workspace não existe mais')).toBe('agente ou workspace não existe mais')
  })
  test('erro do provedor com chave ou endereço com senha não leva o segredo para a tela', () => {
    const t = erroLegivel(
      'fetch falhou em https://usuario:s3nh4Forte@api.exemplo.com com Authorization: Bearer sk-ant-abcdefghijklmnop1234',
    )
    expect(t).not.toContain('s3nh4Forte')
    expect(t).not.toContain('sk-ant-abcdefghijklmnop1234')
    expect(t).toContain('[oculto]')
  })
})
