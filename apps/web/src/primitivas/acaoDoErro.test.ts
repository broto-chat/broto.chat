import { describe, expect, test } from 'bun:test'
import '../comum/i18n'
import { acaoDoErro, textoDoErro } from './acaoDoErro'

describe('erro de conta de IA no chat', () => {
  test('desconectada e login vencido pedem Reconectar conta', () => {
    expect(acaoDoErro('conta_desconectada')?.rotulo).toBe('Reconnect account')
    expect(acaoDoErro('login_expirado')?.rotulo).toBe('Reconnect account')
  })
  test('conta nunca conectada pede Conectar contas de IA', () => {
    expect(acaoDoErro('sem_conta')?.rotulo).toBe('Connect AI accounts')
  })
  test('crédito e limite levam às contas, sem prometer reconectar', () => {
    expect(acaoDoErro('credito_esgotado')?.rotulo).toBe('See AI accounts')
    expect(acaoDoErro('limite_esgotado')?.rotulo).toBe('See AI accounts')
  })
  test('erro desconhecido ou sem código: sem botão e com o prefixo de sempre', () => {
    expect(acaoDoErro('falha_do_provedor')).toBeNull()
    expect(acaoDoErro(undefined)).toBeNull()
    expect(textoDoErro('Deu ruim', 'falha_do_provedor')).toBe("Couldn't finish: Deu ruim")
  })
  test('com botão, o texto do motor vai como veio', () => {
    expect(textoDoErro('A conta de IA (Claude) está desconectada.', 'conta_desconectada')).toBe(
      'A conta de IA (Claude) está desconectada.',
    )
  })
})
