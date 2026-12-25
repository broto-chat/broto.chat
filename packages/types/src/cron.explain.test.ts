import { describe, expect, test } from 'bun:test'
import { describeWhen, explain } from './cron'
import { inLanguage } from './i18n'
import { useLanguageInTests } from './testLanguage'

describe('describes in English', () => {
  test('standard phrases', () => {
    expect(explain('0 9 * * 1-5')).toBe('Monday to Friday at 09:00')
    expect(explain('*/15 * * * *')).toBe('every 15 min')
    expect(explain('0 14 * * 2,4')).toBe('Tuesdays and Thursdays, at 14:00')
    expect(explain('0 9 * * 1')).toBe('every Monday at 09:00')
    expect(explain('5 4 1 2 *')).toBe('at a custom time')
  })
})

describe('describes in Portuguese', () => {
  useLanguageInTests('pt-BR')
  test('standard phrases', () => {
    expect(explain('0 9 * * 1-5')).toBe('de segunda a sexta às 09:00')
    expect(explain('0 14 * * 2,4')).toBe('terças e quintas, às 14:00')
    expect(explain('0 9 * * 1')).toBe('toda segunda às 09:00')
  })
})

describe('the "when" of a routine', () => {
  const routines = [
    { quando: '0 9 * * 1-5', gatilho: 'schedule' },
    { quando: '0 9 * * 6', gatilho: 'schedule' },
    { quando: 'once', gatilho: 'schedule' },
    { quando: 'webhook', gatilho: 'webhook' },
    { quando: 'github:pr.aberto@time/app', gatilho: 'github' },
  ]
  test('in English', () => {
    expect(inLanguage('en', () => routines.map(describeWhen))).toEqual([
      'Monday to Friday at 09:00',
      'every Saturday at 09:00',
      'once',
      'when the address is called',
      'on PR opened in time/app',
    ])
  })
  test('in Portuguese', () => {
    expect(inLanguage('pt-BR', () => routines.map(describeWhen))).toEqual([
      'de segunda a sexta às 09:00',
      'todo sábado às 09:00',
      'uma vez',
      'quando o endereço for chamado',
      'quando houver PR aberto em time/app',
    ])
  })
})
