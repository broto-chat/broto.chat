import { expect, test } from 'bun:test'
import { relogio, tipoDeGravacao } from './gravador'

test('picks the first type the browser records', () => {
  expect(tipoDeGravacao((t) => t.startsWith('audio/webm'))).toBe('audio/webm;codecs=opus')
  expect(tipoDeGravacao((t) => t === 'audio/mp4')).toBe('audio/mp4')
  expect(tipoDeGravacao(() => false)).toBe('')
})

test('clock in m:ss', () => {
  expect(relogio(0)).toBe('0:00')
  expect(relogio(7_400)).toBe('0:07')
  expect(relogio(125_000)).toBe('2:05')
})
