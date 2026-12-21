import { describe, expect, test } from 'bun:test'
import { config } from '../packages/config/src/index'
import { provedorDe, resumo, separaModelo } from './avaliacao'

describe('script da avaliação cega', () => {
  test('lê fornecedor e modelo', () => {
    expect(separaModelo('anthropic:modelo-x')).toEqual({
      fornecedor: 'anthropic',
      modelo: 'modelo-x',
    })
    expect(separaModelo('openai:gpt-5:mini')).toEqual({ fornecedor: 'openai', modelo: 'gpt-5:mini' })
    expect(() => separaModelo('gpt-5')).toThrow('fornecedor:modelo')
    expect(separaModelo('claude-code:modelo-y')).toEqual({ fornecedor: 'claude-code', modelo: 'modelo-y' })
  })

  test('claude-code usa o login do plano: sem chave, só precisa achar o binário', () => {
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

  test('sem chave não roda, e só conhece os dois fornecedores', () => {
    const vazio = config({})
    expect(() => provedorDe('anthropic', vazio)).toThrow('ANTHROPIC_API_KEY')
    expect(() => provedorDe('openai', vazio)).toThrow('OPENAI_API_KEY')
    expect(() => provedorDe('outro', vazio)).toThrow('fornecedor desconhecido')
    expect(provedorDe('anthropic', config({ ANTHROPIC_API_KEY: 'x' })).responde).toBeFunction()
  })

  test('o resumo diz placar e adesão', () => {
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
    expect(texto).toContain('nova.md (B) venceu 2')
    expect(texto).toContain('Adesão no rastro: A 50%, B 100%')
    expect(texto).not.toContain('mesmo fornecedor')
  })

  test('o resumo avisa quando o juiz é do mesmo fornecedor', () => {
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
    expect(texto).toContain('juiz do mesmo fornecedor')
    expect(texto).toContain('a adesão pesa mais que o placar')
  })
})
