import { expect, test } from 'bun:test'
import {
  fellWithoutNotice,
  machineSituation,
  outsideMachineReason,
  SILENCE_MS,
  SLEEPING_UNTIL_MS,
} from './machineOnAir'

const now = Date.UTC(2026, 11, 16, 12, 30)

test('conectada e com sinal recente está ligada; calada demais, dormindo', () => {
  expect(machineSituation({ conectada: true, vistaEm: now - 5_000, saiuSemAviso: false }, now)).toBe('ligada')
  expect(machineSituation({ conectada: true, vistaEm: now - SILENCE_MS - 1, saiuSemAviso: false }, now)).toBe(
    'dormindo',
  )
})

test('caiu sem aviso há pouco está dormindo; há muito tempo, fora', () => {
  expect(machineSituation({ conectada: false, vistaEm: now - 60_000, saiuSemAviso: true }, now)).toBe(
    'dormindo',
  )
  expect(
    machineSituation({ conectada: false, vistaEm: now - SLEEPING_UNTIL_MS - 1, saiuSemAviso: true }, now),
  ).toBe('fora')
})

test('desligada de propósito ou nunca vista está fora', () => {
  expect(machineSituation({ conectada: false, vistaEm: now - 1_000, saiuSemAviso: false }, now)).toBe('fora')
  expect(machineSituation({ conectada: false, vistaEm: null, saiuSemAviso: true }, now)).toBe('fora')
})

test('só a conexão que morreu sem fechar conta como queda sem aviso', () => {
  expect(fellWithoutNotice(1006)).toBe(true)
  expect(fellWithoutNotice(1011)).toBe(true)
  expect(fellWithoutNotice(1000)).toBe(false)
  expect(fellWithoutNotice(1005)).toBe(false)
  expect(fellWithoutNotice(4002)).toBe(false)
})

test('o motivo diz desde quando e quanto tempo esperou, sem travessão', () => {
  const seenIn = Date.UTC(2026, 11, 16, 12, 12)
  const outside = outsideMachineReason({
    situacao: 'fora',
    vistaEm: seenIn,
    esperouMs: 120_000,
    agora: now,
    fuso: 'America/Sao_Paulo',
  })
  expect(outside).toBe("The agent's computer has been offline since 09:12. I tried for 2 minutes.")
  const sleeping = outsideMachineReason({
    situacao: 'dormindo',
    vistaEm: seenIn,
    esperouMs: 30_000,
    agora: now,
    fuso: 'America/Sao_Paulo',
  })
  expect(sleeping).toBe(
    "The agent's computer seems to be asleep since 09:12. I waited 30 seconds and it did not wake up.",
  )
  for (const t of [outside, sleeping]) expect(t).not.toContain('\u2014')
})

test('outro dia leva a data; nunca vista diz que não ligou', () => {
  const yesterday = Date.UTC(2026, 11, 15, 20, 5)
  expect(
    outsideMachineReason({
      situacao: 'fora',
      vistaEm: yesterday,
      esperouMs: 60_000,
      agora: now,
      fuso: 'America/Sao_Paulo',
    }),
  ).toBe("The agent's computer has been offline since 15/12 at 17:05. I tried for 1 minute.")
  expect(
    outsideMachineReason({ situacao: 'fora', vistaEm: null, esperouMs: 60_000, agora: now, fuso: 'UTC' }),
  ).toBe("The agent's computer has never connected yet. I tried for 1 minute.")
})
