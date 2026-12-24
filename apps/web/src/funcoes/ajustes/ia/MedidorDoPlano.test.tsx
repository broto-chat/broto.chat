import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { UsoDoPlano } from './planoDeUso'

const p = (e: number, s: number) => ({ execucoes: 1, entrada: e, saida: s, equivalente: null })
const conta = { id: 'c1', apelido: 'Pessoal', plano: 'max' }
const uso = (conexao: UsoDoPlano['conexao']): UsoDoPlano => ({
  conexao,
  hoje: p(1, 1),
  seteDias: p(5, 5),
  mes: p(20, 10),
  versaoPrecos: '2026-12',
})

const janela = globalThis as unknown as { window?: unknown }
janela.window ??= { addEventListener: () => {}, location: { pathname: '/', search: '', hash: '' } }
const { PlanoDeUso } = await import('./MedidorDoPlano')

describe('PlanoDeUso', () => {
  test('no plan shows the empty state with an action', () => {
    const html = renderToStaticMarkup(<PlanoDeUso uso={uso({ estado: 'sem_plano' })} />)
    expect(html).toContain('medidor-vazio')
    expect(html).toContain('<button')
  })
  test('connected and at the limit show the account and the state badge', () => {
    const ok = renderToStaticMarkup(<PlanoDeUso uso={uso({ estado: 'conectado', conta, limiteAte: null })} />)
    expect(ok).toContain('Pessoal')
    expect(ok).not.toContain('medidor-vazio')
    const lim = renderToStaticMarkup(
      <PlanoDeUso uso={uso({ estado: 'limite', conta, limiteAte: Date.now() + 3_600_000 })} />,
    )
    expect(lim).toContain('medidor-selo limite')
  })
  test('server sign-in shows the plan without an account name', () => {
    const server = { id: null, apelido: '', plano: 'max' }
    const html = renderToStaticMarkup(
      <PlanoDeUso uso={uso({ estado: 'conectado', conta: server, limiteAte: null })} />,
    )
    expect(html).toContain('max')
    expect(html).not.toContain('medidor-vazio')
  })
  test('account that needs sign-in shows the error badge', () => {
    const html = renderToStaticMarkup(
      <PlanoDeUso uso={uso({ estado: 'precisa_entrar', conta, limiteAte: null })} />,
    )
    expect(html).toContain('medidor-selo erro')
  })
})
