import { describe, expect, test } from 'bun:test'
import { descreve } from './cron'
import { usaIdiomaNosTestes } from './idiomaNosTestes'

describe('describes in English', () => {
  test('standard phrases', () => {
    expect(descreve('0 9 * * 1-5')).toBe('Monday to Friday at 09:00')
    expect(descreve('*/15 * * * *')).toBe('every 15 min')
    expect(descreve('0 14 * * 2,4')).toBe('Tuesdays and Thursdays, at 14:00')
    expect(descreve('0 9 * * 1')).toBe('every Monday at 09:00')
    expect(descreve('5 4 1 2 *')).toBe('at a custom time')
  })
})

describe('describes in Portuguese', () => {
  usaIdiomaNosTestes('pt-BR')
  test('standard phrases', () => {
    expect(descreve('0 9 * * 1-5')).toBe('de segunda a sexta às 09:00')
    expect(descreve('0 14 * * 2,4')).toBe('terças e quintas, às 14:00')
    expect(descreve('0 9 * * 1')).toBe('toda segunda às 09:00')
  })
})
