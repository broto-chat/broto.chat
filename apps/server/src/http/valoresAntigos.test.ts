import { expect, test } from 'bun:test'
import { enumeraAceitandoAntigo } from './esquemas'

test('a schema built for a renamed field accepts the old Portuguese value and answers in English', () => {
  const esquema = enumeraAceitandoAntigo('pages.state', ['active', 'archived'])
  expect(esquema.parse('arquivada')).toBe('archived')
  expect(esquema.parse('archived')).toBe('archived')
  expect(esquema.parse('ativa')).toBe('active')
  expect(esquema.safeParse('sugerida').success).toBe(false)
  expect(esquema.safeParse(3).success).toBe(false)
})

test('optional and default keep working around the preprocessing', () => {
  const opcional = enumeraAceitandoAntigo('memories.state', ['active', 'suggested']).optional()
  expect(opcional.parse(undefined)).toBeUndefined()
  expect(opcional.parse('sugerida')).toBe('suggested')
  const padrao = enumeraAceitandoAntigo('tasks.priority', ['low', 'normal', 'high']).default('normal')
  expect(padrao.parse(undefined)).toBe('normal')
  expect(padrao.parse('alta')).toBe('high')
})
