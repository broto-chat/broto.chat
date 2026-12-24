import { createHash, createPublicKey, verify } from 'node:crypto'
import { tr } from '../i18n'

export const PUBLIC_KEY = ''

const DER_ED25519_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')

function base64(line: string | undefined, size: number, o: string): Buffer {
  const b = Buffer.from((line ?? '').trim(), 'base64')
  if (b.length !== size) throw new Error(tr('sig.invalid', { o: o }))
  return b
}

function check(msg: Buffer, signature: Buffer, pk: Buffer) {
  const key = createPublicKey({
    key: Buffer.concat([DER_ED25519_PREFIX, pk]),
    format: 'der',
    type: 'spki',
  })
  return verify(null, msg, key, signature)
}

export function checkSumSignature(sums: string, minisig: string | null, publicKey = PUBLIC_KEY) {
  if (!publicKey) throw new Error(tr('sig.noKey'))
  if (!minisig) throw new Error(tr('sig.noSig'))
  const pub = base64(publicKey, 42, tr('sig.publicKey'))
  if (pub.subarray(0, 2).toString('latin1') !== 'Ed') throw new Error(tr('sig.publicKeyInvalid'))
  const l = minisig.split(/\r?\n/)
  const sig = base64(l[1], 74, 'assinatura')
  const global = base64(l[3], 64, tr('sig.commentSig'))
  const comment = (l[2] ?? '').startsWith('trusted comment: ') ? (l[2] ?? '').slice(17) : null
  if (comment === null) throw new Error(tr('sig.sigInvalid'))
  const alg = sig.subarray(0, 2).toString('latin1')
  if (alg !== 'Ed' && alg !== 'ED') throw new Error(tr('sig.sigInvalid'))
  if (!sig.subarray(2, 10).equals(pub.subarray(2, 10))) throw new Error(tr('sig.otherKey'))
  const data = Buffer.from(sums, 'utf8')
  const msg = alg === 'ED' ? createHash('blake2b512').update(data).digest() : data
  const pk = pub.subarray(10)
  const raw = sig.subarray(10)
  if (!check(msg, raw, pk)) throw new Error(tr('sig.sumsBad'))
  if (!check(Buffer.concat([raw, Buffer.from(comment, 'utf8')]), global, pk))
    throw new Error(tr('sig.sumsBad'))
}
