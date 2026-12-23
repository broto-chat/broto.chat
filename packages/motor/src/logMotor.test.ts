import { expect, spyOn, test } from 'bun:test'
import { camposDaExecucao, type LogMotor, logNoConsole } from './motor/comum'

test('os campos trazem a execução, o agente, o workspace e a etapa', () => {
  const e = { id: 'x1', agenteId: 'a1', workspaceId: 'w1' }
  expect(camposDaExecucao(e)).toEqual({ execucao: 'x1', agente: 'a1', workspace: 'w1' })
  expect(camposDaExecucao(e, 'resumo')).toEqual({
    execucao: 'x1',
    agente: 'a1',
    workspace: 'w1',
    etapa: 'resumo',
  })
})

test('sem log do servidor, vai para o console numa linha só, sem segredo', () => {
  const chave = `sk-ant-${'x'.repeat(40)}`
  const saida = spyOn(console, 'error').mockImplementation(() => {})
  try {
    const log: LogMotor = logNoConsole
    log.error('run failed', { execucao: 'x1', erro: `chave ${chave}` })
    const escrito = saida.mock.calls.flat().join(' ')
    expect(escrito).toContain('[motor] run failed')
    expect(escrito).toContain('execucao=x1')
    expect(escrito).not.toContain(chave)
  } finally {
    saida.mockRestore()
  }
})
