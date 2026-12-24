import { expect, spyOn, test } from 'bun:test'
import { consoleLog, type EngineLog, runFields } from './engine/common'

test('the fields carry the run, the agent, the workspace and the stage', () => {
  const e = { id: 'x1', agenteId: 'a1', workspaceId: 'w1' }
  expect(runFields(e)).toEqual({ execucao: 'x1', agente: 'a1', workspace: 'w1' })
  expect(runFields(e, 'resumo')).toEqual({
    execucao: 'x1',
    agente: 'a1',
    workspace: 'w1',
    etapa: 'resumo',
  })
})

test('without the server log, it goes to the console on a single line, without secrets', () => {
  const key = `sk-ant-${'x'.repeat(40)}`
  const output = spyOn(console, 'error').mockImplementation(() => {})
  try {
    const log: EngineLog = consoleLog
    log.error('run failed', { execucao: 'x1', erro: `chave ${key}` })
    const written = output.mock.calls.flat().join(' ')
    expect(written).toContain('[motor] run failed')
    expect(written).toContain('execucao=x1')
    expect(written).not.toContain(key)
  } finally {
    output.mockRestore()
  }
})
