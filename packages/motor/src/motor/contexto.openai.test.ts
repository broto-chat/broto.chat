import { expect, test } from 'bun:test'
import { ehDaOpenAi } from './contexto'

test('it is OpenAI only by the address host', () => {
  expect(ehDaOpenAi('https://api.openai.com/v1')).toBe(true)
  expect(ehDaOpenAi('https://openai.com')).toBe(true)
  expect(ehDaOpenAi('http://localhost:11434/v1')).toBe(false)
  expect(ehDaOpenAi('http://meu-proxy/openai.com/v1')).toBe(false)
  expect(ehDaOpenAi('https://openai.com.exemplo.net/v1')).toBe(false)
  expect(ehDaOpenAi('https://naoopenai.com/v1')).toBe(false)
  expect(ehDaOpenAi('não é endereço')).toBe(false)
})
