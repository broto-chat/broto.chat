import { describe, expect, test } from 'bun:test'
import '../common/i18n'
import { errorAction, errorText } from './errorAction'

describe('AI account error in chat', () => {
  test('disconnected and expired login ask for Reconnect account', () => {
    expect(errorAction('conta_desconectada')?.rotulo).toBe('Reconnect account')
    expect(errorAction('login_expirado')?.rotulo).toBe('Reconnect account')
  })
  test('a never-connected account asks for Connect AI accounts', () => {
    expect(errorAction('sem_conta')?.rotulo).toBe('Connect AI accounts')
  })
  test('credit and limit lead to the accounts, without promising to reconnect', () => {
    expect(errorAction('credito_esgotado')?.rotulo).toBe('See AI accounts')
    expect(errorAction('limite_esgotado')?.rotulo).toBe('See AI accounts')
  })
  test('unknown error or no code: no button and with the usual prefix', () => {
    expect(errorAction('falha_do_provedor')).toBeNull()
    expect(errorAction(undefined)).toBeNull()
    expect(errorText('Went wrong', 'falha_do_provedor')).toBe("Couldn't finish: Went wrong")
  })
  test('with a button, the engine text goes as it came', () => {
    expect(errorText('The AI account (Claude) is disconnected.', 'conta_desconectada')).toBe(
      'The AI account (Claude) is disconnected.',
    )
  })
})
