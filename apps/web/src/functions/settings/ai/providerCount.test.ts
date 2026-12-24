import { expect, test } from 'bun:test'
import type { Agent, AiAccount } from '@broto/types'
import { providerSummary } from './providerCount'

const account = (provider: AiAccount['provedor'], state: AiAccount['estado'] = 'active') =>
  ({
    id: `${provider}-${state}`,
    provedor: provider,
    estado: state,
    removidaEm: null,
  }) as unknown as AiAccount
const agent = (provider: Agent['provedor']) => ({ id: provider, provedor: provider }) as unknown as Agent

test('each provider says how many accounts it has, how many agents use it and what needs attention', () => {
  const r = providerSummary(
    [account('claude-code'), account('claude-code', 'limit'), account('openai', 'invalid')],
    [agent('claude-code'), agent('claude-code'), agent('openai')],
    { claudeDetectado: false, chaves: [] },
  )
  expect(r.map((x) => [x.id, x.texto, x.conectado, x.atencao])).toEqual([
    ['claude-code', '2 accounts · 2 agents use it', true, null],
    ['codex', 'Not connected', false, null],
    ['anthropic', 'Not connected', false, null],
    ['openai', '1 account · 1 agent uses it', false, 'invalida'],
    ['ollama', 'Not connected', false, null],
  ])
})

test('claude detected on the server and a vault key count as connected', () => {
  const r = providerSummary([], [], { claudeDetectado: true, chaves: ['anthropic'] })
  expect(r.find((x) => x.id === 'claude-code')).toMatchObject({
    texto: 'Detected on this server',
    conectado: true,
  })
  expect(r.find((x) => x.id === 'anthropic')).toMatchObject({ texto: 'Key from the vault', conectado: true })
})

test('all accounts at the limit need attention', () => {
  const r = providerSummary([account('anthropic', 'limit')], [], { claudeDetectado: false, chaves: [] })
  expect(r.find((x) => x.id === 'anthropic')?.atencao).toBe('limite')
})
