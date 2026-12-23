import { describe, expect, test } from 'bun:test'
import '../comum/i18n'
import { acaoDoErro, textoDoErro } from './acaoDoErro'

describe('AI account error in chat', () => {
  test('disconnected and expired login ask for Reconnect account', () => {
    expect(acaoDoErro('conta_desconectada')?.rotulo).toBe('Reconnect account')
    expect(acaoDoErro('login_expirado')?.rotulo).toBe('Reconnect account')
  })
  test('a never-connected account asks for Connect AI accounts', () => {
    expect(acaoDoErro('sem_conta')?.rotulo).toBe('Connect AI accounts')
  })
  test('credit and limit lead to the accounts, without promising to reconnect', () => {
    expect(acaoDoErro('credito_esgotado')?.rotulo).toBe('See AI accounts')
    expect(acaoDoErro('limite_esgotado')?.rotulo).toBe('See AI accounts')
  })
  test('unknown error or no code: no button and with the usual prefix', () => {
    expect(acaoDoErro('falha_do_provedor')).toBeNull()
    expect(acaoDoErro(undefined)).toBeNull()
    expect(textoDoErro('Went wrong', 'falha_do_provedor')).toBe("Couldn't finish: Went wrong")
  })
  test('with a button, the engine text goes as it came', () => {
    expect(textoDoErro('The AI account (Claude) is disconnected.', 'conta_desconectada')).toBe(
      'The AI account (Claude) is disconnected.',
    )
  })
})
