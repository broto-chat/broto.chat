import {
  createCipheriv,
  createECDH,
  createHmac,
  createPrivateKey,
  createSign,
  randomBytes,
} from 'node:crypto'
import type { Banco } from '@broto/db'
import type { Cifra } from './cifra'

export interface ChavesVapid {
  publica: string
  privada: string
}

export interface Inscricao {
  endpoint: string
  p256dh: string
  auth: string
}

export interface AvisoPush {
  titulo: string
  texto: string
  url: string
  etiqueta?: string
}

const b64 = (b: Buffer | Uint8Array) => Buffer.from(b).toString('base64url')
const desb64 = (s: string) => Buffer.from(s, 'base64url')

const CHAVE_ESTADO = 'vapid'
const DELIMITADOR_DO_ULTIMO_REGISTRO = 2
const VALIDADE_DO_VAPID_S = 12 * 3600

export async function chavesVapid(db: Banco, cifra: Cifra): Promise<ChavesVapid> {
  const guardada = db.estadoServidor<{ publica: string; privada: string }>(CHAVE_ESTADO)?.valor
  if (guardada) {
    try {
      return { publica: guardada.publica, privada: await cifra.decifra(guardada.privada) }
    } catch {}
  }
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  const novas = { publica: b64(ecdh.getPublicKey()), privada: b64(ecdh.getPrivateKey()) }
  db.defineEstadoServidor(CHAVE_ESTADO, { publica: novas.publica, privada: await cifra.cifra(novas.privada) })
  return novas
}

const SERVICOS_DE_PUSH_DOS_NAVEGADORES = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /(^|\.)push\.apple\.com$/,
  /(^|\.)notify\.windows\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
]
export function endpointValido(endpoint: string): boolean {
  if (endpoint.length > 2048) return false
  let u: URL
  try {
    u = new URL(endpoint)
  } catch {
    return false
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false
  return SERVICOS_DE_PUSH_DOS_NAVEGADORES.some((r) => r.test(u.hostname.toLowerCase()))
}

function hkdf(sal: Buffer, ikm: Buffer, info: Buffer, tam: number) {
  const prk = createHmac('sha256', sal).update(ikm).digest()
  return createHmac('sha256', prk)
    .update(Buffer.concat([info, Buffer.from([1])]))
    .digest()
    .subarray(0, tam)
}

export function cifraCorpo(
  insc: Inscricao,
  texto: Buffer,
  efemeraFixaDeTeste?: { privada: Buffer; sal: Buffer },
): Buffer {
  const ua = desb64(insc.p256dh)
  const autenticacao = desb64(insc.auth)
  if (ua.length !== 65 || ua[0] !== 4 || autenticacao.length !== 16) throw new Error('invalid subscription')
  const ecdh = createECDH('prime256v1')
  if (efemeraFixaDeTeste) ecdh.setPrivateKey(efemeraFixaDeTeste.privada)
  else ecdh.generateKeys()
  const publicaAs = ecdh.getPublicKey()
  const sal = efemeraFixaDeTeste?.sal ?? randomBytes(16)
  const segredo = ecdh.computeSecret(ua)
  const ikm = hkdf(autenticacao, segredo, Buffer.concat([Buffer.from('WebPush: info\0'), ua, publicaAs]), 32)
  const chave = hkdf(sal, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16)
  const nonce = hkdf(sal, ikm, Buffer.from('Content-Encoding: nonce\0'), 12)
  const c = createCipheriv('aes-128-gcm', chave, nonce)
  const cifrado = Buffer.concat([
    c.update(Buffer.concat([texto, Buffer.from([DELIMITADOR_DO_ULTIMO_REGISTRO])])),
    c.final(),
    c.getAuthTag(),
  ])
  const tamanhoRegistro = Buffer.alloc(4)
  tamanhoRegistro.writeUInt32BE(4096)
  return Buffer.concat([sal, tamanhoRegistro, Buffer.from([publicaAs.length]), publicaAs, cifrado])
}

export function autorizacaoVapid(
  endpoint: string,
  k: ChavesVapid,
  contato: string,
  agora = Date.now(),
): string {
  const u = new URL(endpoint)
  const cab = b64(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const corpo = b64(
    Buffer.from(
      JSON.stringify({ aud: u.origin, exp: Math.floor(agora / 1000) + VALIDADE_DO_VAPID_S, sub: contato }),
    ),
  )
  const pub = desb64(k.publica)
  const chavePrivada = createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      d: k.privada,
      x: b64(pub.subarray(1, 33)),
      y: b64(pub.subarray(33, 65)),
    },
    format: 'jwk',
  })
  const assinatura = createSign('SHA256')
    .update(`${cab}.${corpo}`)
    .sign({ key: chavePrivada, dsaEncoding: 'ieee-p1363' })
  return `vapid t=${cab}.${corpo}.${b64(assinatura)}, k=${k.publica}`
}

export type Envio = 'enviado' | 'expirada' | 'falhou'
type Busca = (url: string, init: RequestInit) => Promise<Response>

export async function enviaPush(
  insc: Inscricao,
  aviso: AvisoPush,
  k: ChavesVapid,
  contato: string,
  busca: Busca = fetch,
): Promise<Envio> {
  if (!endpointValido(insc.endpoint)) return 'expirada'
  try {
    const corpo = cifraCorpo(insc, Buffer.from(JSON.stringify(aviso)))
    const r = await busca(insc.endpoint, {
      method: 'POST',
      headers: {
        authorization: autorizacaoVapid(insc.endpoint, k, contato),
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        ttl: '3600',
        urgency: 'high',
      },
      body: corpo,
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })
    if (r.status === 404 || r.status === 410) return 'expirada'
    return r.ok ? 'enviado' : 'falhou'
  } catch {
    return 'falhou'
  }
}
