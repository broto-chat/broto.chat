import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { confereSoma } from './verifica'

const bytes = new TextEncoder().encode('zip content')
const soma = createHash('sha256').update(bytes).digest('hex')
const nome = 'broto.chat-0.3.0-mac-arm64.zip'

describe('confereSoma', () => {
  test('accepts when the checksum matches', () => {
    expect(() => confereSoma(bytes, `${soma}  ${nome}\n`, nome)).not.toThrow()
    expect(() => confereSoma(bytes, `${soma} *${nome}\n`, nome)).not.toThrow()
  })
  test('rejects without SHA256SUMS', () => {
    expect(() => confereSoma(bytes, null, nome)).toThrow('SHA256SUMS')
  })
  test('rejects when the checksum does not match', () => {
    expect(() => confereSoma(bytes, `${'0'.repeat(64)}  ${nome}\n`, nome)).toThrow('SHA-256')
  })
  test('rejects when the file is not in the list', () => {
    expect(() => confereSoma(bytes, `${soma}  outro.zip\n`, nome)).toThrow('SHA-256')
  })
})
