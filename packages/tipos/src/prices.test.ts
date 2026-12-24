import { expect, test } from 'bun:test'
import { custo, custoParaLimite, PRECOS, temPreco } from './provedores'

test('known models of every provider have a default price', () => {
  for (const m of ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'gpt-5', 'gpt-5-mini']) {
    expect(PRECOS[m]).toBeDefined()
    expect(temPreco('anthropic', m)).toBe(true)
  }
  expect(custo('openai', 'gpt-5', 1_000_000, 1_000_000)).toBeCloseTo(11.25)
})

test('a model without a price returns null, not zero', () => {
  expect(custo('openai', 'modelo-novo', 1000, 1000)).toBeNull()
  expect(temPreco('openai', 'modelo-novo')).toBe(false)
})

test('the workspace own price applies and local costs zero', () => {
  expect(custo('openai', 'modelo-novo', 1_000_000, 0, { 'modelo-novo': { entrada: 3, saida: 9 } })).toBe(3)
  expect(custo('ollama', 'llama', 1000, 1000)).toBe(0)
})
