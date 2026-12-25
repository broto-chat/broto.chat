import { expect, test } from 'bun:test'
import type { ScopeItem } from '@broto/types'
import { chipsOf, lowerLevels } from './scopeChips'

const item = (grupo: string, motivo: ScopeItem['motivo']): ScopeItem => ({
  grupo,
  nome: grupo,
  acesso: 'nenhum',
  doAgente: 'nenhum',
  motivo,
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
