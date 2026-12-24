import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { UsoDoPlano } from './usagePlan'

const p = (e: number, s: number) => ({ execucoes: 1, entrada: e, saida: s, equivalente: null })
const account = { id: 'c1', apelido: 'Pessoal', plano: 'max' }
const usage = (connection: UsoDoPlano['conexao']): UsoDoPlano => ({
  conexao: connection,
  hoje: p(1, 1),
  seteDias: p(5, 5),
  mes: p(20, 10),
  versaoPrecos: '2026-12',
})

const janela = globalThis as unknown as { window?: unknown }
janela.window ??= { addEventListener: () => {}, location: { pathname: '/', search: '', hash: '' } }
const { UsagePlan: PlanoDeUso } = await import('./PlanMeter')

describe('PlanoDeUso', () => {
  test('no plan shows the empty state with an action', () => {
    const html = renderToStaticMarkup(<PlanoDeUso uso={usage({ estado: 'sem_plano' })} />)
    expect(html).toContain('medidor-vazio')
    expect(html).toContain('<button')
  })
  test('connected and at the limit show the account and the state badge', () => {
    const ok = renderToStaticMarkup(
      <PlanoDeUso uso={usage({ estado: 'conectado', conta: account, limiteAte: null })} />,
    )
    expect(ok).toContain('Pessoal')
    expect(ok).not.toContain('medidor-vazio')
    const limit = renderToStaticMarkup(
      <PlanoDeUso uso={usage({ estado: 'limite', conta: account, limiteAte: Date.now() + 3_600_000 })} />,
    )
    expect(limit).toContain('medidor-selo limite')
  })
  test('server sign-in shows the plan without an account name', () => {
    const server = { id: null, apelido: '', plano: 'max' }
    const html = renderToStaticMarkup(
      <PlanoDeUso uso={usage({ estado: 'conectado', conta: server, limiteAte: null })} />,
    )
    expect(html).toContain('max')
    expect(html).not.toContain('medidor-vazio')
  })
  test('account that needs sign-in shows the error badge', () => {
    const html = renderToStaticMarkup(
      <PlanoDeUso uso={usage({ estado: 'precisa_entrar', conta: account, limiteAte: null })} />,
    )
    expect(html).toContain('medidor-selo erro')
  })
})
