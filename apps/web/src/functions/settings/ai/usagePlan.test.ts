import { describe, expect, test } from 'bun:test'
import { largestPeriod, planView, rollbackHour, tokensTotal, type UsoDoPlano } from './usagePlan'

const p = (e: number, s: number) => ({ execucoes: 1, entrada: e, saida: s, equivalente: null })
const account = { id: 'c1', apelido: 'Pessoal', plano: 'max' }

describe('planoDeUso', () => {
  test('maps the connection state to the screen view', () => {
    expect(planView({ estado: 'sem_plano' })).toBe('vazio')
    expect(planView({ estado: 'conectado', conta: account, limiteAte: null })).toBe('conectado')
    expect(planView({ estado: 'limite', conta: account, limiteAte: 1 })).toBe('limite')
    expect(planView({ estado: 'precisa_entrar', conta: account, limiteAte: null })).toBe('erro')
    expect(planView({ estado: 'desativado', conta: account, limiteAte: null })).toBe('erro')
  })
  test('sums tokens and finds the largest period', () => {
    expect(tokensTotal(p(3, 4))).toBe(7)
    const u: UsoDoPlano = {
      conexao: { estado: 'sem_plano' },
      hoje: p(1, 1),
      seteDias: p(5, 5),
      mes: p(20, 10),
      versaoPrecos: '2026-12',
    }
    expect(largestPeriod(u)).toBe(30)
    expect(largestPeriod({ ...u, hoje: p(0, 0), seteDias: p(0, 0), mes: p(0, 0) })).toBe(1)
  })
  test('return time only exists in the future', () => {
    expect(rollbackHour(null)).toBeNull()
    expect(rollbackHour(1000, 2000)).toBeNull()
    expect(rollbackHour(Date.now() + 60_000)).toMatch(/^\d{2}:\d{2}$/)
  })
})
