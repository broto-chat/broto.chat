import { describe, expect, test } from 'bun:test'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { confereAssinaturaDasSomas } from './assinatura'

// Chave de teste, gerada na hora: nunca é a chave de verdade.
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
  test('aceita a assinatura certa, nas duas formas do minisign', () => {
    expect(() => confereAssinaturaDasSomas(somas, assina(k, somas, 'ED'), k.pub)).not.toThrow()
    expect(() => confereAssinaturaDasSomas(somas, assina(k, somas, 'Ed'), k.pub)).not.toThrow()
  })
  test('recusa soma alterada', () => {
    const ruim = somas.replace('a', 'b')
    expect(() => confereAssinaturaDasSomas(ruim, assina(k, somas), k.pub)).toThrow('does not match')
  })
  test('recusa assinatura de outra chave, mesmo com o mesmo id', () => {
    const outra = par(k.id)
    expect(() => confereAssinaturaDasSomas(somas, assina(outra, somas), k.pub)).toThrow('does not match')
  })
  test('recusa id de chave diferente', () => {
    const outra = par(Buffer.from('ffffffffffffffff', 'hex').subarray(0, 8))
    expect(() => confereAssinaturaDasSomas(somas, assina(outra, somas), k.pub)).toThrow('another key')
  })
  test('recusa comentário assinado adulterado', () => {
    const m = assina(k, somas).replace('timestamp:1', 'timestamp:2')
    expect(() => confereAssinaturaDasSomas(somas, m, k.pub)).toThrow('does not match')
  })
  test('recusa sem assinatura, com lixo, ou sem chave pública', () => {
    expect(() => confereAssinaturaDasSomas(somas, null, k.pub)).toThrow('has no SHA256SUMS signature')
    expect(() => confereAssinaturaDasSomas(somas, 'lixo', k.pub)).toThrow('invalid')
    expect(() => confereAssinaturaDasSomas(somas, assina(k, somas), '')).toThrow('public signing key')
  })
})
