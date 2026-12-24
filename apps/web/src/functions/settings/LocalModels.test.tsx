import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { CapacityBadge, LocalModelBody, shortAddress } from './LocalModels'

const source = { procura: async () => ({ runtimes: [] }), testa: async () => 'so_conversa' as const }
const body = (search: Parameters<typeof LocalModelBody>[0]['busca']) =>
  renderToStaticMarkup(<LocalModelBody busca={search} fonte={source} aoProcurar={() => {}} />)

describe('models on this computer', () => {
  test('searching', () => {
    const h = body({ estado: 'procurando' })
    expect(h).toContain('Looking for Ollama and LM Studio…')
    expect(h).toContain('aria-live="polite"')
  })
  test('nothing found', () => {
    const h = body({
      estado: 'ok',
      dados: { runtimes: [{ nome: 'Ollama', base: 'http://127.0.0.1:11434/v1', modelos: [] }] },
    })
    expect(h).toContain('No local models here.')
    expect(h).toContain('Look again')
  })
  test('error', () => {
    const h = body({ estado: 'erro' })
    expect(h).toContain('Could not look right now.')
    expect(h).toContain('Try again')
  })
  test('found: groups, badges, Test only on untested and RAM warning', () => {
    const h = body({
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
    expect(shortAddress('http://127.0.0.1:1234/v1')).toBe('127.0.0.1:1234')
    expect(renderToStaticMarkup(<CapacityBadge capacidade="nao_testado" testando />)).toContain('Testing…')
  })
})

describe('models on this computer: review adjustments', () => {
  test('error uses only role=alert and the RAM warning uses the warning icon', () => {
    const h = renderToStaticMarkup(
      <LocalModelBody busca={{ estado: 'erro' }} fonte={source} aoProcurar={() => {}} />,
    )
    expect(h).toContain('role="alert"')
    expect(h).not.toContain('aria-live')
    const ok = renderToStaticMarkup(
      <LocalModelBody
        busca={{
          estado: 'ok',
          dados: {
            runtimes: [
              { nome: 'Ollama', base: 'http://127.0.0.1:11434/v1', modelos: [{ id: 'x', aviso: 'ram' }] },
            ],
          },
        }}
        fonte={source}
        aoProcurar={() => {}}
      />,
    )
    expect(ok).toContain('modelo-local-aviso')
    expect(ok).not.toContain('pontos-estaticos')
  })
  test('missing route (404) hides the block', () => {
    const h = renderToStaticMarkup(
      <LocalModelBody busca={{ estado: 'indisponivel' }} fonte={source} aoProcurar={() => {}} />,
    )
    expect(h).toBe('')
  })
  test('searching shows the ellipsis only once', () => {
    const h = renderToStaticMarkup(
      <LocalModelBody busca={{ estado: 'procurando' }} fonte={source} aoProcurar={() => {}} />,
    )
    expect(h.match(/…/g)?.length).toBe(1)
  })
})
