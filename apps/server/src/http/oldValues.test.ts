import { expect, test } from 'bun:test'
import { listAcceptingOld } from './schemas'

test('a schema built for a renamed field accepts the old Portuguese value and answers in English', () => {
  const schema = listAcceptingOld('pages.state', ['active', 'archived'])
  expect(schema.parse('arquivada')).toBe('archived')
  expect(schema.parse('archived')).toBe('archived')
  expect(schema.parse('ativa')).toBe('active')
  expect(schema.safeParse('sugerida').success).toBe(false)
  expect(schema.safeParse(3).success).toBe(false)
})

test('optional and default keep working around the preprocessing', () => {
  const opcional = listAcceptingOld('memories.state', ['active', 'suggested']).optional()
  expect(opcional.parse(undefined)).toBeUndefined()
  expect(opcional.parse('sugerida')).toBe('suggested')
  const defaultValue = listAcceptingOld('tasks.priority', ['low', 'normal', 'high']).default('normal')
  expect(defaultValue.parse(undefined)).toBe('normal')
  expect(defaultValue.parse('alta')).toBe('high')
})
