import { expect, test } from 'bun:test'
import { isFromOpenAi } from './context'

test('it is OpenAI only by the address host', () => {
  expect(isFromOpenAi('https://api.openai.com/v1')).toBe(true)
  expect(isFromOpenAi('https://openai.com')).toBe(true)
  expect(isFromOpenAi('http://localhost:11434/v1')).toBe(false)
  expect(isFromOpenAi('http://meu-proxy/openai.com/v1')).toBe(false)
  expect(isFromOpenAi('https://openai.com.exemplo.net/v1')).toBe(false)
  expect(isFromOpenAi('https://naoopenai.com/v1')).toBe(false)
  expect(isFromOpenAi('não é endereço')).toBe(false)
})
