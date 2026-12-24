import { expect, test } from 'bun:test'
import { clock, recordingType } from './recorder'

test('picks the first type the browser records', () => {
  expect(recordingType((t) => t.startsWith('audio/webm'))).toBe('audio/webm;codecs=opus')
  expect(recordingType((t) => t === 'audio/mp4')).toBe('audio/mp4')
  expect(recordingType(() => false)).toBe('')
})

test('clock in m:ss', () => {
  expect(clock(0)).toBe('0:00')
  expect(clock(7_400)).toBe('0:07')
  expect(clock(125_000)).toBe('2:05')
})
