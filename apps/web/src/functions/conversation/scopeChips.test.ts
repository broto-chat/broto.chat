import { expect, test } from 'bun:test'
import type { ScopeItem } from '@broto/types'
import { changesOnAgent, chipsOf, hasAppAccess, lowerLevels, reasonText, rowState } from './scopeChips'

const item = (group: string, reason: ScopeItem['motivo']): ScopeItem => ({
  grupo: group,
  nome: group,
  acesso: 'nenhum',
  doAgente: 'nenhum',
  motivo: reason,
})

test('offers only the current level and the ones below', () => {
  expect(lowerLevels('escrever')).toEqual(['escrever', 'ler', 'nenhum'])
  expect(lowerLevels('ler')).toEqual(['ler', 'nenhum'])
  expect(lowerLevels('nenhum')).toEqual([])
})

test('what was removed in the conversation is never hidden behind the counter', () => {
  const { shown, hidden } = chipsOf(
    [
      item('comandos', 'desligado-no-agente'),
      item('gestao', 'desligado-no-agente'),
      item('cofre', 'tirado-na-conversa'),
    ],
    2,
  )
  expect(shown.map((x) => x.grupo)).toEqual(['cofre', 'comandos'])
  expect(hidden).toBe(1)
})

const nothing = { pode: [], naoPode: [item('web', 'desligado-no-agente')], restrito: false }

test('a failed read is not reported as an agent without access', () => {
  expect(rowState({ scope: null, failed: true }, false)).toBe('readFailed')
  expect(rowState({ scope: { ...nothing, restrito: true }, failed: false }, false)).toBe('restricted')
})

test('an agent with a connected app is never said to touch nothing', () => {
  expect(rowState({ scope: nothing, failed: false }, false)).toBe('onlyTalks')
  expect(rowState({ scope: nothing, failed: false }, true)).toBe('appsOnly')
  expect(hasAppAccess({ 'app:1': 'escrever' })).toBe(true)
  expect(hasAppAccess({ 'app:1': 'nenhum', web: 'escrever' })).toBe(false)
})

test('each cannot has a reason written out', () => {
  for (const reason of ['desligado-no-agente', 'sem-maquina', 'tirado-na-conversa'] as const)
    expect(reasonText(item('computador', reason))).toBeTruthy()
  expect(changesOnAgent(item('computador', 'sem-maquina'))).toBe(true)
})
