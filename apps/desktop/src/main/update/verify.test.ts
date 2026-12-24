import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { checkSum } from './verify'

const bytes = new TextEncoder().encode('zip content')
const sum = createHash('sha256').update(bytes).digest('hex')
const name = 'broto.chat-0.3.0-mac-arm64.zip'

describe('confereSoma', () => {
  test('accepts when the checksum matches', () => {
    expect(() => checkSum(bytes, `${sum}  ${name}\n`, name)).not.toThrow()
    expect(() => checkSum(bytes, `${sum} *${name}\n`, name)).not.toThrow()
  })
  test('rejects without SHA256SUMS', () => {
    expect(() => checkSum(bytes, null, name)).toThrow('SHA256SUMS')
  })
  test('rejects when the checksum does not match', () => {
    expect(() => checkSum(bytes, `${'0'.repeat(64)}  ${name}\n`, name)).toThrow('SHA-256')
  })
  test('rejects when the file is not in the list', () => {
    expect(() => checkSum(bytes, `${sum}  outro.zip\n`, name)).toThrow('SHA-256')
  })
})
