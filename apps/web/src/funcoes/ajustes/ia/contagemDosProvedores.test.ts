import { expect, test } from 'bun:test'
import type { Agente, ContaIa } from '@broto/tipos'
import { resumoDosProvedores } from './contagemDosProvedores'

const conta = (provedor: ContaIa['provedor'], estado: ContaIa['estado'] = 'ativa') =>
  ({ id: `${provedor}-${estado}`, provedor, estado, removidaEm: null }) as unknown as ContaIa
const agente = (provedor: Agente['provedor']) => ({ id: provedor, provedor }) as unknown as Agente

test('cada provedor diz quantas contas tem, quantos agentes usam e o que pede atenção', () => {
  const r = resumoDosProvedores(
    [conta('claude-code'), conta('claude-code', 'limite'), conta('openai', 'invalida')],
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

test('claude detectado no servidor e chave do cofre contam como conectado', () => {
  const r = resumoDosProvedores([], [], { claudeDetectado: true, chaves: ['anthropic'] })
  expect(r.find((x) => x.id === 'claude-code')).toMatchObject({
    texto: 'Detected on this server',
    conectado: true,
  })
  expect(r.find((x) => x.id === 'anthropic')).toMatchObject({ texto: 'Key from the vault', conectado: true })
})

test('todas as contas no limite pedem atenção', () => {
  const r = resumoDosProvedores([conta('anthropic', 'limite')], [], { claudeDetectado: false, chaves: [] })
  expect(r.find((x) => x.id === 'anthropic')?.atencao).toBe('limite')
})
