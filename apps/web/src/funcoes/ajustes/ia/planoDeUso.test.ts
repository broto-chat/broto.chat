import { describe, expect, test } from 'bun:test'
import { horaDeVolta, maiorPeriodo, totalDeTokens, type UsoDoPlano, visaoDoPlano } from './planoDeUso'

const p = (e: number, s: number) => ({ execucoes: 1, entrada: e, saida: s, equivalente: null })
const conta = { id: 'c1', apelido: 'Pessoal', plano: 'max' }

describe('planoDeUso', () => {
  test('maps the connection state to the screen view', () => {
    expect(visaoDoPlano({ estado: 'sem_plano' })).toBe('vazio')
    expect(visaoDoPlano({ estado: 'conectado', conta, limiteAte: null })).toBe('conectado')
    expect(visaoDoPlano({ estado: 'limite', conta, limiteAte: 1 })).toBe('limite')
    expect(visaoDoPlano({ estado: 'precisa_entrar', conta, limiteAte: null })).toBe('erro')
    expect(visaoDoPlano({ estado: 'desativado', conta, limiteAte: null })).toBe('erro')
  })
  test('sums tokens and finds the largest period', () => {
    expect(totalDeTokens(p(3, 4))).toBe(7)
    const u: UsoDoPlano = {
      conexao: { estado: 'sem_plano' },
      hoje: p(1, 1),
      seteDias: p(5, 5),
      mes: p(20, 10),
      versaoPrecos: '2026-12',
    }
    expect(maiorPeriodo(u)).toBe(30)
    expect(maiorPeriodo({ ...u, hoje: p(0, 0), seteDias: p(0, 0), mes: p(0, 0) })).toBe(1)
  })
  test('return time only exists in the future', () => {
    expect(horaDeVolta(null)).toBeNull()
    expect(horaDeVolta(1000, 2000)).toBeNull()
    expect(horaDeVolta(Date.now() + 60_000)).toMatch(/^\d{2}:\d{2}$/)
  })
})
