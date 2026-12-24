import { expect, test } from 'bun:test'
import { englishRole, englishText, englishValue, englishVocabulary, RENAMED_VALUES } from './renamedValues'

test('converts the old Portuguese value to English and leaves the rest alone', () => {
  expect(englishValue('tasks.state', 'a_fazer')).toBe('todo')
  expect(englishValue('tasks.state', 'revisao')).toBe('review')
  expect(englishValue('tasks.state', 'done')).toBe('done')
  expect(englishValue('tasks.priority', 'alta')).toBe('high')
  expect(englishValue('tasks.priority', 'normal')).toBe('normal')
  expect(englishValue('routines.trigger_type', 'agenda')).toBe('schedule')
  expect(englishValue('routines.schedule', 'uma vez')).toBe('once')
  expect(englishValue('routines.schedule', '0 9 * * *')).toBe('0 9 * * *')
})

test('keeps what is not a string as it came', () => {
  expect(englishValue('tasks.state', undefined)).toBeUndefined()
  expect(englishValue('tasks.state', null)).toBeNull()
  expect(englishValue('tasks.state', 3)).toBe(3)
})

test('englishText is the same conversion for a string', () => {
  expect(englishText('tasks.state', 'fazendo')).toBe('doing')
  expect(englishText('tasks.state', 'doing')).toBe('doing')
})

test('no new value is also an old value of the same field', () => {
  for (const values of Object.values(RENAMED_VALUES))
    for (const fresh of Object.values(values)) expect(Object.keys(values)).not.toContain(fresh)
})

test('the agent vocabulary and the built-in role ids accept the old words', () => {
  expect(englishVocabulary('verdict', 'aprova')).toBe('approve')
  expect(englishVocabulary('verdict', 'reject')).toBe('reject')
  expect(englishVocabulary('watchCondition', 'sumir')).toBe('disappear')
  expect(englishVocabulary('watchType', 'pagina')).toBe('page')
  expect(englishVocabulary('silence', '[[silencio]]')).toBe('[[silence]]')
  expect(englishRole('dono')).toBe('owner')
  expect(englishRole('membro')).toBe('member')
  expect(englishRole('c123')).toBe('c123')
})
