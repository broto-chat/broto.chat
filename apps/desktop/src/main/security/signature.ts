import { createHash, createPublicKey, verify } from 'node:crypto'
import { tr } from '../i18n'

export const CHAVE_PUBLICA = ''

const PREFIXO_ED25519_DER = Buffer.from('302a300506032b6570032100', 'hex')

function base64(linha: string | undefined, tamanho: number, o: string): Buffer {
  const b = Buffer.from((linha ?? '').trim(), 'base64')
  if (b.length !== tamanho) throw new Error(tr('sig.invalid', { o: o }))
  return b
}

function confere(msg: Buffer, assinatura: Buffer, pk: Buffer) {
  const chave = createPublicKey({
    key: Buffer.concat([PREFIXO_ED25519_DER, pk]),
    format: 'der',
    type: 'spki',
  })
  return verify(null, msg, chave, assinatura)
}

export function confereAssinaturaDasSomas(
  somas: string,
  minisig: string | null,
  chavePublica = CHAVE_PUBLICA,
) {
  if (!chavePublica) throw new Error(tr('sig.noKey'))
  if (!minisig) throw new Error(tr('sig.noSig'))
  const pub = base64(chavePublica, 42, tr('sig.publicKey'))
  if (pub.subarray(0, 2).toString('latin1') !== 'Ed') throw new Error(tr('sig.publicKeyInvalid'))
  const l = minisig.split(/\r?\n/)
  const sig = base64(l[1], 74, 'assinatura')
  const global = base64(l[3], 64, tr('sig.commentSig'))
  const comentario = (l[2] ?? '').startsWith('trusted comment: ') ? (l[2] ?? '').slice(17) : null
  if (comentario === null) throw new Error(tr('sig.sigInvalid'))
  const alg = sig.subarray(0, 2).toString('latin1')
  if (alg !== 'Ed' && alg !== 'ED') throw new Error(tr('sig.sigInvalid'))
  if (!sig.subarray(2, 10).equals(pub.subarray(2, 10))) throw new Error(tr('sig.otherKey'))
  const dados = Buffer.from(somas, 'utf8')
  const msg = alg === 'ED' ? createHash('blake2b512').update(dados).digest() : dados
  const pk = pub.subarray(10)
  const raw = sig.subarray(10)
  if (!confere(msg, raw, pk)) throw new Error(tr('sig.sumsBad'))
  if (!confere(Buffer.concat([raw, Buffer.from(comentario, 'utf8')]), global, pk))
    throw new Error(tr('sig.sumsBad'))
}
