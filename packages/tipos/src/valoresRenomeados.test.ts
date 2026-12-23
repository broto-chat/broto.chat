import { expect, test } from 'bun:test'
import {
  cargoEmIngles,
  textoEmIngles,
  VALORES_RENOMEADOS,
  valorEmIngles,
  vocabularioEmIngles,
} from './valoresRenomeados'

test('converts the old Portuguese value to English and leaves the rest alone', () => {
  expect(valorEmIngles('tasks.state', 'a_fazer')).toBe('todo')
  expect(valorEmIngles('tasks.state', 'revisao')).toBe('review')
  expect(valorEmIngles('tasks.state', 'done')).toBe('done')
  expect(valorEmIngles('tasks.priority', 'alta')).toBe('high')
  expect(valorEmIngles('tasks.priority', 'normal')).toBe('normal')
  expect(valorEmIngles('routines.trigger_type', 'agenda')).toBe('schedule')
  expect(valorEmIngles('routines.schedule', 'uma vez')).toBe('once')
  expect(valorEmIngles('routines.schedule', '0 9 * * *')).toBe('0 9 * * *')
})

test('keeps what is not a string as it came', () => {
  expect(valorEmIngles('tasks.state', undefined)).toBeUndefined()
  expect(valorEmIngles('tasks.state', null)).toBeNull()
  expect(valorEmIngles('tasks.state', 3)).toBe(3)
})

test('textoEmIngles is the same conversion for a string', () => {
  expect(textoEmIngles('tasks.state', 'fazendo')).toBe('doing')
  expect(textoEmIngles('tasks.state', 'doing')).toBe('doing')
})

test('no new value is also an old value of the same field', () => {
  for (const valores of Object.values(VALORES_RENOMEADOS))
    for (const novo of Object.values(valores)) expect(Object.keys(valores)).not.toContain(novo)
})

test('the agent vocabulary and the built-in role ids accept the old words', () => {
  expect(vocabularioEmIngles('verdict', 'aprova')).toBe('approve')
  expect(vocabularioEmIngles('verdict', 'reject')).toBe('reject')
  expect(vocabularioEmIngles('watchCondition', 'sumir')).toBe('disappear')
  expect(vocabularioEmIngles('watchType', 'pagina')).toBe('page')
  expect(vocabularioEmIngles('silence', '[[silencio]]')).toBe('[[silence]]')
  expect(cargoEmIngles('dono')).toBe('owner')
  expect(cargoEmIngles('membro')).toBe('member')
  expect(cargoEmIngles('c123')).toBe('c123')
})
