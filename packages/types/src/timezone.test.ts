import { describe, expect, test } from 'bun:test'
import { useLanguageInTests } from './testLanguage'
import { dateTimeInTimezone, timezoneHour, timezoneWhen } from './timezone'

useLanguageInTests('pt-BR')

// 16/12/2026 20:02 UTC = 17:02 em São Paulo
const T = Date.UTC(2026, 11, 16, 20, 2)

describe('time in the workspace time zone', () => {
  test('does not come out in UTC', () => {
    expect(timezoneHour(T, 'America/Sao_Paulo')).toBe('17:02')
    expect(timezoneHour(T, 'UTC')).toBe('20:02')
    expect(dateTimeInTimezone(T, 'America/Sao_Paulo')).toBe('16/12/2026, 17:02')
  })

  test('an invalid time zone falls back to Sao Paulo instead of breaking', () => {
    expect(timezoneHour(T, 'Nada/Disso')).toBe('17:02')
    expect(timezoneHour(T, '')).toBe('17:02')
  })

  test('says the day when it is not today', () => {
    const timezone = 'America/Sao_Paulo'
    expect(timezoneWhen(T + 30 * 60_000, timezone, T)).toBe('17:32')
    // 09:00 do dia seguinte em São Paulo
    expect(timezoneWhen(Date.UTC(2026, 11, 17, 12, 0), timezone, T)).toBe('amanhã às 09:00')
    expect(timezoneWhen(Date.UTC(2026, 11, 18, 12, 0), timezone, T)).toBe('18/12 às 09:00')
  })
})
