import { describe, expect, test } from 'bun:test'
import { accountProblem, backWhen, readableLine } from './accountProblem'

const admin = { agent: 'Lia', accounts: true, apps: true }
const guest = { agent: 'Lia', accounts: false, apps: false }
const of = (codigo: string | undefined, extra = {}) => ({
  codigo,
  provedor: 'Claude',
  texto: 'raw',
  ...extra,
})

describe('AI account problem', () => {
  test.each([
    ['sem_conta', 'No AI account connected.', 'Connect account'],
    ['conta_desconectada', 'The Claude account was signed out.', 'Reconnect account'],
    ['login_expirado', 'The Claude account sign-in expired.', 'Reconnect account'],
    ['credito_esgotado', 'The Claude account ran out of credit.', 'See AI accounts'],
    ['limite_esgotado', 'The Claude account reached its limit.', 'See AI accounts'],
    ['falha_do_provedor', 'Claude did not answer.', undefined],
    ['pedido_grande_demais', 'The request is too large for Claude.', 'See apps'],
    ['contexto_estourado', 'Something read was too large for Claude.', undefined],
    ['reply_cut', 'The reply got too long and was cut off.', undefined],
  ])('%s has its own sentence and button', (code, title, button) => {
    const problem = accountProblem(of(code), admin)
    expect(problem.title).toBe(title)
    expect(problem.support).not.toBe('raw')
    expect(problem.button?.label).toBe(button)
  })

  test('without a provider the sentence still reads well', () => {
    const problem = accountProblem(of('falha_do_provedor', { provedor: undefined }), admin)
    expect(problem.title).toBe('The AI provider did not answer.')
  })

  test('an old item without a code shows the first readable line only', () => {
    const problem = accountProblem(of(undefined, { texto: '{"error":1}\nIt broke: {"a":2}' }), admin)
    expect(problem).toEqual({ title: 'I could not finish.', support: 'It broke', button: null })
    expect(readableLine('x'.repeat(200))).toHaveLength(120)
  })

  test('waiting says the agent carries on', () => {
    const problem = accountProblem(of('conta_desconectada', { waiting: true }), admin)
    expect(problem.support).toBe('Lia keeps trying for 30 minutes and carries on if it comes back.')
  })

  test('without permission there is no button, only who to talk to', () => {
    const failed = accountProblem(of('login_expirado'), guest)
    expect(failed.button).toBeNull()
    expect(failed.support).toBe("Ask whoever looks after the team's AI accounts.")
    const waiting = accountProblem(of('login_expirado', { waiting: true }), guest)
    expect(waiting.support).toContain('keeps trying')
    expect(waiting.support).toEndWith("Ask whoever looks after the team's AI accounts.")
    expect(accountProblem(of('pedido_grande_demais'), guest).support).toBe(
      "Ask whoever looks after the team's apps.",
    )
  })

  test('the return time says the day when it is not today', () => {
    const now = new Date(2026, 0, 10, 9).getTime()
    expect(backWhen(new Date(2026, 0, 10, 15).getTime(), now)).toStartWith('at ')
    expect(backWhen(new Date(2026, 0, 11, 15).getTime(), now)).toStartWith('tomorrow at ')
    expect(backWhen(new Date(2026, 0, 14, 15).getTime(), now)).toContain('14')
  })
})
