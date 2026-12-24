import { expect, test } from 'bun:test'
import { noticePhrase } from './noticeRoutine'

test('private repository asks to connect GitHub', () => {
  expect(noticePhrase('repositório privado: conecte o GitHub')).toBe(
    'Repositório privado: conecte o GitHub for this routine to run.',
  )
})

test('other reasons only get a capital initial and a period', () => {
  expect(noticePhrase('GitHub limited reads right now')).toBe('GitHub limited reads right now.')
  expect(noticePhrase('')).toBe('')
})

test('the English reason also asks to connect GitHub', () => {
  expect(noticePhrase('private repository: connect GitHub')).toBe(
    'Private repository: connect GitHub for this routine to run.',
  )
})
