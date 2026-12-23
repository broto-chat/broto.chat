import { describe, expect, test } from 'bun:test'
import { dataHoraNoFuso, horaNoFuso, quandoNoFuso } from './horario'
import { usaIdiomaNosTestes } from './idiomaNosTestes'

usaIdiomaNosTestes('pt-BR')

// 16/12/2026 20:02 UTC = 17:02 em São Paulo
const T = Date.UTC(2026, 11, 16, 20, 2)

describe('time in the workspace time zone', () => {
  test('does not come out in UTC', () => {
    expect(horaNoFuso(T, 'America/Sao_Paulo')).toBe('17:02')
    expect(horaNoFuso(T, 'UTC')).toBe('20:02')
    expect(dataHoraNoFuso(T, 'America/Sao_Paulo')).toBe('16/12/2026, 17:02')
  })

  test('an invalid time zone falls back to Sao Paulo instead of breaking', () => {
    expect(horaNoFuso(T, 'Nada/Disso')).toBe('17:02')
    expect(horaNoFuso(T, '')).toBe('17:02')
  })

  test('says the day when it is not today', () => {
    const fuso = 'America/Sao_Paulo'
    expect(quandoNoFuso(T + 30 * 60_000, fuso, T)).toBe('17:32')
    // 09:00 do dia seguinte em São Paulo
    expect(quandoNoFuso(Date.UTC(2026, 11, 17, 12, 0), fuso, T)).toBe('amanhã às 09:00')
    expect(quandoNoFuso(Date.UTC(2026, 11, 18, 12, 0), fuso, T)).toBe('18/12 às 09:00')
  })
})
