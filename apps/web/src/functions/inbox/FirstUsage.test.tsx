import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { currentStep, FirstUsage } from './FirstUsage'

const screen = (ai: boolean, agent: boolean) =>
  renderToStaticMarkup(
    <FirstUsage
      workspace="Broto Team"
      mascot={{ nome: 'Seiva', cor: 'ouro', agenteId: 'ag-seiva' }}
      ready={{ ia: ai, agente: agent }}
      onFollow={() => {}}
      onLater={() => {}}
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

  it('asks for the model while the connected account has none chosen', () => {
    const h = renderToStaticMarkup(
      <FirstUsage
        workspace="Broto Team"
        mascot={{ nome: 'Seiva', cor: 'ouro', agenteId: 'ag-seiva' }}
        ready={{
          ia: false,
          agente: false,
          pendente: {
            missing: 'model',
            accountId: 'ci-1',
            apelido: 'Ollama',
            models: ['mistral', 'qwen2.5'],
            until: null,
          },
        }}
        onFollow={() => {}}
        onLater={() => {}}
      />,
    )
    expect(h).toContain('Choose model')
    expect(h).toContain('Choose a model for Ollama')
    expect(h).not.toContain('Claude account')
  })
})
