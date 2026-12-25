import { describe, expect, test } from 'bun:test'
import { config } from '../packages/config/src/index'
import { providerOf, splitModel, summary } from './evaluation'

describe('blind evaluation script', () => {
  test('reads provider and model', () => {
    expect(splitModel('anthropic:modelo-x')).toEqual({
      fornecedor: 'anthropic',
      modelo: 'modelo-x',
    })
    expect(splitModel('openai:gpt-5:mini')).toEqual({ fornecedor: 'openai', modelo: 'gpt-5:mini' })
    expect(() => splitModel('gpt-5')).toThrow('provider:model')
    expect(splitModel('claude-code:modelo-y')).toEqual({ fornecedor: 'claude-code', modelo: 'modelo-y' })
  })

  test('claude-code uses the plan login: without a key, it only needs to find the binary', () => {
    const empty = config({})
    const seen: string[] = []
    const p = providerOf('claude-code', empty, (bin) => {
      seen.push(bin)
      return `/usr/bin/${bin}`
    })
    expect(p.responde).toBeFunction()
    expect(seen).toEqual(['claude'])
    expect(() => providerOf('claude-code', empty, () => null)).toThrow('CLAUDE_BIN')
  })

  test('without a key it does not run, and it only knows the two providers', () => {
    const empty = config({})
    expect(() => providerOf('anthropic', empty)).toThrow('ANTHROPIC_API_KEY')
    expect(() => providerOf('openai', empty)).toThrow('OPENAI_API_KEY')
    expect(() => providerOf('outro', empty)).toThrow('unknown provider')
    expect(providerOf('anthropic', config({ ANTHROPIC_API_KEY: 'x' })).responde).toBeFunction()
  })

  test('the summary states the score and adherence', () => {
    const text = summary({
      quando: '2026-12-21T12:00:00.000Z',
      caso: 'confere-antes-do-pr',
      versoes: { A: 'atual.md', B: 'nova.md' },
      candidato: 'anthropic m',
      juiz: 'openai j',
      juizDoMesmoFornecedor: false,
      rodadas: [],
      placar: { A: 0, B: 2, empate: 0 },
      adesao: { A: 50, B: 100 },
    })
    expect(text).toContain('nova.md (B) won 2')
    expect(text).toContain('Trace adherence: A 50%, B 100%')
    expect(text).not.toContain('same provider')
  })

  test('the summary warns when the judge is from the same provider', () => {
    const text = summary({
      quando: '2026-12-21T12:00:00.000Z',
      caso: 'confere-antes-do-pr',
      versoes: { A: 'atual.md', B: 'nova.md' },
      candidato: 'claude-code m1',
      juiz: 'claude-code m2',
      juizDoMesmoFornecedor: true,
      rodadas: [],
      placar: { A: 0, B: 2, empate: 0 },
      adesao: { A: 50, B: 100 },
    })
    expect(text).toContain('judge from the same provider')
    expect(text).toContain('adherence weighs more than the score')
  })
})
