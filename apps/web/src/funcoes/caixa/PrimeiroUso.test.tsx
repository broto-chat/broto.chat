import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { PrimeiroUso, passoAtual } from './PrimeiroUso'

const tela = (ia: boolean, agente: boolean) =>
  renderToStaticMarkup(
    <PrimeiroUso
      workspace="Broto Team"
      mascote={{ nome: 'Seiva', cor: 'ouro', agenteId: 'ag-seiva' }}
      pronto={{ ia, agente }}
      segue={() => {}}
      depois={() => {}}
    />,
  )

describe('first use', () => {
  it('walks through the account, then the agent, then the request', () => {
    expect(passoAtual({ ia: false, agente: false })).toBe(2)
    expect(passoAtual({ ia: true, agente: false })).toBe(3)
    expect(passoAtual({ ia: true, agente: true })).toBe(4)
  })

  it('offers the three kinds of account while none is connected', () => {
    const h = tela(false, false)
    expect(h).toContain('Claude account')
    expect(h).toContain('API key')
    expect(h).toContain('Local model')
    expect(h).toContain('Do this later')
  })

  it('asks for the first agent once an account is connected', () => {
    const h = tela(true, false)
    expect(h).toContain('Create agent')
    expect(h).not.toContain('Claude account')
  })
})
