import { expect, test } from 'bun:test'
import type { Agent, AiAccount } from '@broto/tipos'
import { resumoDosProvedores } from './contagemDosProvedores'

const conta = (provedor: AiAccount['provedor'], estado: AiAccount['estado'] = 'active') =>
  ({ id: `${provedor}-${estado}`, provedor, estado, removidaEm: null }) as unknown as AiAccount
const agente = (provedor: Agent['provedor']) => ({ id: provedor, provedor }) as unknown as Agent

test('each provider says how many accounts it has, how many agents use it and what needs attention', () => {
  const r = resumoDosProvedores(
    [conta('claude-code'), conta('claude-code', 'limit'), conta('openai', 'invalid')],
    [agente('claude-code'), agente('claude-code'), agente('openai')],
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
  const r = resumoDosProvedores([], [], { claudeDetectado: true, chaves: ['anthropic'] })
  expect(r.find((x) => x.id === 'claude-code')).toMatchObject({
    texto: 'Detected on this server',
    conectado: true,
  })
  expect(r.find((x) => x.id === 'anthropic')).toMatchObject({ texto: 'Key from the vault', conectado: true })
})

test('all accounts at the limit need attention', () => {
  const r = resumoDosProvedores([conta('anthropic', 'limit')], [], { claudeDetectado: false, chaves: [] })
  expect(r.find((x) => x.id === 'anthropic')?.atencao).toBe('limite')
})
