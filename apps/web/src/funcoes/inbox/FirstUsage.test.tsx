import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { currentStep, FirstUsage } from './FirstUsage'

const screen = (ai: boolean, agent: boolean) =>
  renderToStaticMarkup(
    <FirstUsage
      workspace="Broto Team"
      mascote={{ nome: 'Seiva', cor: 'ouro', agenteId: 'ag-seiva' }}
      pronto={{ ia: ai, agente: agent }}
      segue={() => {}}
      depois={() => {}}
    />,
  )

describe('first use', () => {
  it('walks through the account, then the agent, then the request', () => {
    expect(currentStep({ ia: false, agente: false })).toBe(2)
    expect(currentStep({ ia: true, agente: false })).toBe(3)
    expect(currentStep({ ia: true, agente: true })).toBe(4)
  })

  it('offers the three kinds of account while none is connected', () => {
    const h = screen(false, false)
    expect(h).toContain('Claude account')
    expect(h).toContain('API key')
    expect(h).toContain('Local model')
    expect(h).toContain('Do this later')
  })

  it('asks for the first agent once an account is connected', () => {
    const h = screen(true, false)
    expect(h).toContain('Create agent')
    expect(h).not.toContain('Claude account')
  })
})
