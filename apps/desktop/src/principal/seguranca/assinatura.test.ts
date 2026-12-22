import { describe, expect, test } from 'bun:test'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { confereAssinaturaDasSomas } from './assinatura'

// Test key, generated on the spot: never the real key.
function par(id = Buffer.from('0123456789abcdef', 'hex').subarray(0, 8)) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const pk = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)
  const pub = Buffer.concat([Buffer.from('Ed'), id, pk]).toString('base64')
  return { pub, privateKey, id }
}

function assina(
  k: ReturnType<typeof par>,
  somas: string,
  alg: 'Ed' | 'ED' = 'ED',
  comentario = 'timestamp:1',
) {
  const dados = Buffer.from(somas)
  const msg = alg === 'ED' ? createHash('blake2b512').update(dados).digest() : dados
  const s = sign(null, msg, k.privateKey)
  const g = sign(null, Buffer.concat([s, Buffer.from(comentario)]), k.privateKey)
  return [
    'untrusted comment: signature from minisign secret key',
    Buffer.concat([Buffer.from(alg), k.id, s]).toString('base64'),
    `trusted comment: ${comentario}`,
    g.toString('base64'),
    '',
  ].join('\n')
}

const somas = `${'a'.repeat(64)}  broto.chat-1.0.0-mac-arm64.zip\n`

describe('confereAssinaturaDasSomas', () => {
  const k = par()
  test('accepts the right signature, in both minisign forms', () => {
    expect(() => confereAssinaturaDasSomas(somas, assina(k, somas, 'ED'), k.pub)).not.toThrow()
    expect(() => confereAssinaturaDasSomas(somas, assina(k, somas, 'Ed'), k.pub)).not.toThrow()
  })
  test('rejects a changed checksum', () => {
    const ruim = somas.replace('a', 'b')
    expect(() => confereAssinaturaDasSomas(ruim, assina(k, somas), k.pub)).toThrow('does not match')
  })
  test('rejects a signature from another key, even with the same id', () => {
    const outra = par(k.id)
    expect(() => confereAssinaturaDasSomas(somas, assina(outra, somas), k.pub)).toThrow('does not match')
  })
  test('rejects a different key id', () => {
    const outra = par(Buffer.from('ffffffffffffffff', 'hex').subarray(0, 8))
    expect(() => confereAssinaturaDasSomas(somas, assina(outra, somas), k.pub)).toThrow('another key')
  })
  test('rejects a tampered signed comment', () => {
    const m = assina(k, somas).replace('timestamp:1', 'timestamp:2')
    expect(() => confereAssinaturaDasSomas(somas, m, k.pub)).toThrow('does not match')
  })
  test('rejects no signature, garbage, or no public key', () => {
    expect(() => confereAssinaturaDasSomas(somas, null, k.pub)).toThrow('has no SHA256SUMS signature')
    expect(() => confereAssinaturaDasSomas(somas, 'garbage', k.pub)).toThrow('invalid')
    expect(() => confereAssinaturaDasSomas(somas, assina(k, somas), '')).toThrow('public signing key')
  })
})
