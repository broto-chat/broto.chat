import { describe, expect, test } from 'bun:test'
import { config } from '../packages/config/src/index'
import { provedorDe, resumo, separaModelo } from './evaluation'

describe('blind evaluation script', () => {
  test('reads provider and model', () => {
    expect(separaModelo('anthropic:modelo-x')).toEqual({
      fornecedor: 'anthropic',
      modelo: 'modelo-x',
    })
    expect(separaModelo('openai:gpt-5:mini')).toEqual({ fornecedor: 'openai', modelo: 'gpt-5:mini' })
    expect(() => separaModelo('gpt-5')).toThrow('provider:model')
    expect(separaModelo('claude-code:modelo-y')).toEqual({ fornecedor: 'claude-code', modelo: 'modelo-y' })
  })

  test('claude-code uses the plan login: without a key, it only needs to find the binary', () => {
    const vazio = config({})
    const vistos: string[] = []
    const p = provedorDe('claude-code', vazio, (bin) => {
      vistos.push(bin)
      return `/usr/bin/${bin}`
    })
    expect(p.responde).toBeFunction()
    expect(vistos).toEqual(['claude'])
    expect(() => provedorDe('claude-code', vazio, () => null)).toThrow('CLAUDE_BIN')
  })

  test('without a key it does not run, and it only knows the two providers', () => {
    const vazio = config({})
    expect(() => provedorDe('anthropic', vazio)).toThrow('ANTHROPIC_API_KEY')
    expect(() => provedorDe('openai', vazio)).toThrow('OPENAI_API_KEY')
    expect(() => provedorDe('outro', vazio)).toThrow('unknown provider')
    expect(provedorDe('anthropic', config({ ANTHROPIC_API_KEY: 'x' })).responde).toBeFunction()
  })

  test('the summary states the score and adherence', () => {
    const texto = resumo({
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
    expect(texto).toContain('nova.md (B) won 2')
    expect(texto).toContain('Trace adherence: A 50%, B 100%')
    expect(texto).not.toContain('same provider')
  })

  test('the summary warns when the judge is from the same provider', () => {
    const texto = resumo({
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
    expect(texto).toContain('judge from the same provider')
    expect(texto).toContain('adherence weighs more than the score')
  })
})
