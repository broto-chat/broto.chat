import { expect, test } from 'bun:test'
import {
  caiuSemAviso,
  DORMINDO_ATE_MS,
  motivoMaquinaFora,
  SILENCIO_MS,
  situacaoDaMaquina,
} from './maquinaNoAr'

const agora = Date.UTC(2026, 11, 16, 12, 30)

test('conectada e com sinal recente está ligada; calada demais, dormindo', () => {
  expect(situacaoDaMaquina({ conectada: true, vistaEm: agora - 5_000, saiuSemAviso: false }, agora)).toBe(
    'ligada',
  )
  expect(
    situacaoDaMaquina({ conectada: true, vistaEm: agora - SILENCIO_MS - 1, saiuSemAviso: false }, agora),
  ).toBe('dormindo')
})

test('caiu sem aviso há pouco está dormindo; há muito tempo, fora', () => {
  expect(situacaoDaMaquina({ conectada: false, vistaEm: agora - 60_000, saiuSemAviso: true }, agora)).toBe(
    'dormindo',
  )
  expect(
    situacaoDaMaquina({ conectada: false, vistaEm: agora - DORMINDO_ATE_MS - 1, saiuSemAviso: true }, agora),
  ).toBe('fora')
})

test('desligada de propósito ou nunca vista está fora', () => {
  expect(situacaoDaMaquina({ conectada: false, vistaEm: agora - 1_000, saiuSemAviso: false }, agora)).toBe(
    'fora',
  )
  expect(situacaoDaMaquina({ conectada: false, vistaEm: null, saiuSemAviso: true }, agora)).toBe('fora')
})

test('só a conexão que morreu sem fechar conta como queda sem aviso', () => {
  expect(caiuSemAviso(1006)).toBe(true)
  expect(caiuSemAviso(1011)).toBe(true)
  expect(caiuSemAviso(1000)).toBe(false)
  expect(caiuSemAviso(1005)).toBe(false)
  expect(caiuSemAviso(4002)).toBe(false)
})

test('o motivo diz desde quando e quanto tempo esperou, sem travessão', () => {
  const vistaEm = Date.UTC(2026, 11, 16, 12, 12)
  const fora = motivoMaquinaFora({
    situacao: 'fora',
    vistaEm,
    esperouMs: 120_000,
    agora,
    fuso: 'America/Sao_Paulo',
  })
  expect(fora).toBe("The agent's computer has been offline since 09:12. I tried for 2 minutes.")
  const dormindo = motivoMaquinaFora({
    situacao: 'dormindo',
    vistaEm,
    esperouMs: 30_000,
    agora,
    fuso: 'America/Sao_Paulo',
  })
  expect(dormindo).toBe(
    "The agent's computer seems to be asleep since 09:12. I waited 30 seconds and it did not wake up.",
  )
  for (const t of [fora, dormindo]) expect(t).not.toContain('\u2014')
})

test('outro dia leva a data; nunca vista diz que não ligou', () => {
  const ontem = Date.UTC(2026, 11, 15, 20, 5)
  expect(
    motivoMaquinaFora({
      situacao: 'fora',
      vistaEm: ontem,
      esperouMs: 60_000,
      agora,
      fuso: 'America/Sao_Paulo',
    }),
  ).toBe("The agent's computer has been offline since 15/12 at 17:05. I tried for 1 minute.")
  expect(motivoMaquinaFora({ situacao: 'fora', vistaEm: null, esperouMs: 60_000, agora, fuso: 'UTC' })).toBe(
    "The agent's computer has never connected yet. I tried for 1 minute.",
  )
})
