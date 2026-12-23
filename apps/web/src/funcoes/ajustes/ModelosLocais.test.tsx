import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { CorpoModelosLocais, enderecoCurto, SeloCapacidade } from './ModelosLocais'

const fonte = { procura: async () => ({ runtimes: [] }), testa: async () => 'so_conversa' as const }
const corpo = (busca: Parameters<typeof CorpoModelosLocais>[0]['busca']) =>
  renderToStaticMarkup(<CorpoModelosLocais busca={busca} fonte={fonte} aoProcurar={() => {}} />)

describe('models on this computer', () => {
  test('searching', () => {
    const h = corpo({ estado: 'procurando' })
    expect(h).toContain('Looking for Ollama and LM Studio…')
    expect(h).toContain('aria-live="polite"')
  })
  test('nothing found', () => {
    const h = corpo({
      estado: 'ok',
      dados: { runtimes: [{ nome: 'Ollama', base: 'http://127.0.0.1:11434/v1', modelos: [] }] },
    })
    expect(h).toContain('No local models here.')
    expect(h).toContain('Look again')
  })
  test('error', () => {
    const h = corpo({ estado: 'erro' })
    expect(h).toContain('Could not look right now.')
    expect(h).toContain('Try again')
  })
  test('found: groups, badges, Test only on untested and RAM warning', () => {
    const h = corpo({
      estado: 'ok',
      dados: {
        runtimes: [
          {
            nome: 'Ollama',
            base: 'http://127.0.0.1:11434/v1',
            modelos: [
              { id: 'qwen2.5:7b', capacidade: 'bom_com_ferramentas' },
              { id: 'llama3.2:3b', capacidade: 'so_conversa' },
            ],
          },
          {
            nome: 'LM Studio',
            base: 'http://127.0.0.1:1234/v1',
            modelos: [
              {
                id: 'gemma-2-9b',
                aviso: 'This model needs about 6.4 GB and the machine has 8 GB. It may run slowly or freeze.',
              },
            ],
          },
        ],
      },
    } as never)
    expect(h).toContain('127.0.0.1:11434')
    expect(h).toContain('Good with tools')
    expect(h).toContain('Chat only')
    expect(h).toContain('Not tested')
    expect(h.match(/>Test</g)?.length).toBe(1)
    expect(h).toContain('the machine has 8 GB')
  })
  test('short address; testing', () => {
    expect(enderecoCurto('http://127.0.0.1:1234/v1')).toBe('127.0.0.1:1234')
    expect(renderToStaticMarkup(<SeloCapacidade capacidade="nao_testado" testando />)).toContain('Testing…')
  })
})

describe('models on this computer: review adjustments', () => {
  test('error uses only role=alert and the RAM warning uses the warning icon', () => {
    const h = renderToStaticMarkup(
      <CorpoModelosLocais busca={{ estado: 'erro' }} fonte={fonte} aoProcurar={() => {}} />,
    )
    expect(h).toContain('role="alert"')
    expect(h).not.toContain('aria-live')
    const ok = renderToStaticMarkup(
      <CorpoModelosLocais
        busca={{
          estado: 'ok',
          dados: {
            runtimes: [
              { nome: 'Ollama', base: 'http://127.0.0.1:11434/v1', modelos: [{ id: 'x', aviso: 'ram' }] },
            ],
          },
        }}
        fonte={fonte}
        aoProcurar={() => {}}
      />,
    )
    expect(ok).toContain('modelo-local-aviso')
    expect(ok).not.toContain('pontos-estaticos')
  })
  test('missing route (404) hides the block', () => {
    const h = renderToStaticMarkup(
      <CorpoModelosLocais busca={{ estado: 'indisponivel' }} fonte={fonte} aoProcurar={() => {}} />,
    )
    expect(h).toBe('')
  })
  test('searching shows the ellipsis only once', () => {
    const h = renderToStaticMarkup(
      <CorpoModelosLocais busca={{ estado: 'procurando' }} fonte={fonte} aoProcurar={() => {}} />,
    )
    expect(h.match(/…/g)?.length).toBe(1)
  })
})
