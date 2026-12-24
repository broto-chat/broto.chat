import { describe, expect, test } from 'bun:test'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { checkSumSignature } from './signature'

// Test key, generated on the spot: never the real key.
function pair(id = Buffer.from('0123456789abcdef', 'hex').subarray(0, 8)) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const pk = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)
  const pub = Buffer.concat([Buffer.from('Ed'), id, pk]).toString('base64')
  return { pub, privateKey, id }
}

function assina(k: ReturnType<typeof pair>, sums: string, alg: 'Ed' | 'ED' = 'ED', comment = 'timestamp:1') {
  const data = Buffer.from(sums)
  const msg = alg === 'ED' ? createHash('blake2b512').update(data).digest() : data
  const s = sign(null, msg, k.privateKey)
  const g = sign(null, Buffer.concat([s, Buffer.from(comment)]), k.privateKey)
  return [
    'untrusted comment: signature from minisign secret key',
    Buffer.concat([Buffer.from(alg), k.id, s]).toString('base64'),
    `trusted comment: ${comment}`,
    g.toString('base64'),
    '',
  ].join('\n')
}

const sums = `${'a'.repeat(64)}  broto.chat-1.0.0-mac-arm64.zip\n`

describe('confereAssinaturaDasSomas', () => {
  const k = pair()
  test('accepts the right signature, in both minisign forms', () => {
    expect(() => checkSumSignature(sums, assina(k, sums, 'ED'), k.pub)).not.toThrow()
    expect(() => checkSumSignature(sums, assina(k, sums, 'Ed'), k.pub)).not.toThrow()
  })
  test('rejects a changed checksum', () => {
    const bad = sums.replace('a', 'b')
    expect(() => checkSumSignature(bad, assina(k, sums), k.pub)).toThrow('does not match')
  })
  test('rejects a signature from another key, even with the same id', () => {
    const other = pair(k.id)
    expect(() => checkSumSignature(sums, assina(other, sums), k.pub)).toThrow('does not match')
  })
  test('rejects a different key id', () => {
    const other = pair(Buffer.from('ffffffffffffffff', 'hex').subarray(0, 8))
    expect(() => checkSumSignature(sums, assina(other, sums), k.pub)).toThrow('another key')
  })
  test('rejects a tampered signed comment', () => {
    const m = assina(k, sums).replace('timestamp:1', 'timestamp:2')
    expect(() => checkSumSignature(sums, m, k.pub)).toThrow('does not match')
  })
  test('rejects no signature, garbage, or no public key', () => {
    expect(() => checkSumSignature(sums, null, k.pub)).toThrow('has no SHA256SUMS signature')
    expect(() => checkSumSignature(sums, 'garbage', k.pub)).toThrow('invalid')
    expect(() => checkSumSignature(sums, assina(k, sums), '')).toThrow('public signing key')
  })
})
