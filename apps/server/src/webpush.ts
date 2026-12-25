import {
  createCipheriv,
  createECDH,
  createHmac,
  createPrivateKey,
  createSign,
  randomBytes,
} from 'node:crypto'
import type { Db } from '@broto/db'
import type { Cipher } from './cipher'

export interface VapidKeys {
  publica: string
  privada: string
}

export interface Subscription {
  endpoint: string
  p256dh: string
  auth: string
}

export interface PushNotice {
  titulo: string
  texto: string
  url: string
  etiqueta?: string
  key?: string
  browserUrl?: string
}

const b64 = (b: Buffer | Uint8Array) => Buffer.from(b).toString('base64url')
const desb64 = (s: string) => Buffer.from(s, 'base64url')

const STATE_KEY = 'vapid'
const LAST_RECORD_DELIMITER = 2
const VAPID_VALIDITY_S = 12 * 3600

export async function vapidKeys(db: Db, cipher: Cipher): Promise<VapidKeys> {
  const saved = db.serverState<{ publica: string; privada: string }>(STATE_KEY)?.valor
  if (saved) {
    try {
      return { publica: saved.publica, privada: await cipher.decifra(saved.privada) }
    } catch {}
  }
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  const fresh = { publica: b64(ecdh.getPublicKey()), privada: b64(ecdh.getPrivateKey()) }
  db.setServerState(STATE_KEY, { publica: fresh.publica, privada: await cipher.cifra(fresh.privada) })
  return fresh
}

const BROWSER_PUSH_SERVICES = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /(^|\.)push\.apple\.com$/,
  /(^|\.)notify\.windows\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
]
export function validEndpoint(endpoint: string): boolean {
  if (endpoint.length > 2048) return false
  let u: URL
  try {
    u = new URL(endpoint)
  } catch {
    return false
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false
  return BROWSER_PUSH_SERVICES.some((r) => r.test(u.hostname.toLowerCase()))
}

function hkdf(sal: Buffer, ikm: Buffer, info: Buffer, tam: number) {
  const prk = createHmac('sha256', sal).update(ikm).digest()
  return createHmac('sha256', prk)
    .update(Buffer.concat([info, Buffer.from([1])]))
    .digest()
    .subarray(0, tam)
}

export function bodyCipher(
  insc: Subscription,
  text: Buffer,
  testEphemeralPin?: { privada: Buffer; sal: Buffer },
): Buffer {
  const ua = desb64(insc.p256dh)
  const authentication = desb64(insc.auth)
  if (ua.length !== 65 || ua[0] !== 4 || authentication.length !== 16) throw new Error('invalid subscription')
  const ecdh = createECDH('prime256v1')
  if (testEphemeralPin) ecdh.setPrivateKey(testEphemeralPin.privada)
  else ecdh.generateKeys()
  const publicAs = ecdh.getPublicKey()
  const sal = testEphemeralPin?.sal ?? randomBytes(16)
  const secret = ecdh.computeSecret(ua)
  const ikm = hkdf(authentication, secret, Buffer.concat([Buffer.from('WebPush: info\0'), ua, publicAs]), 32)
  const key = hkdf(sal, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16)
  const nonce = hkdf(sal, ikm, Buffer.from('Content-Encoding: nonce\0'), 12)
  const c = createCipheriv('aes-128-gcm', key, nonce)
  const encrypted = Buffer.concat([
    c.update(Buffer.concat([text, Buffer.from([LAST_RECORD_DELIMITER])])),
    c.final(),
    c.getAuthTag(),
  ])
  const recordSize = Buffer.alloc(4)
  recordSize.writeUInt32BE(4096)
  return Buffer.concat([sal, recordSize, Buffer.from([publicAs.length]), publicAs, encrypted])
}

export function autorizacaoVapid(endpoint: string, k: VapidKeys, contact: string, now = Date.now()): string {
  const u = new URL(endpoint)
  const cab = b64(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const body = b64(
    Buffer.from(
      JSON.stringify({ aud: u.origin, exp: Math.floor(now / 1000) + VAPID_VALIDITY_S, sub: contact }),
    ),
  )
  const pub = desb64(k.publica)
  const privateKey = createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      d: k.privada,
      x: b64(pub.subarray(1, 33)),
      y: b64(pub.subarray(33, 65)),
    },
    format: 'jwk',
  })
  const signature = createSign('SHA256')
    .update(`${cab}.${body}`)
    .sign({ key: privateKey, dsaEncoding: 'ieee-p1363' })
  return `vapid t=${cab}.${body}.${b64(signature)}, k=${k.publica}`
}

export type Send = 'enviado' | 'expirada' | 'falhou'
type Search = (url: string, init: RequestInit) => Promise<Response>

export async function sendPush(
  insc: Subscription,
  notice: PushNotice,
  k: VapidKeys,
  contact: string,
  search: Search = fetch,
): Promise<Send> {
  if (!validEndpoint(insc.endpoint)) return 'expirada'
  try {
    const body = bodyCipher(insc, Buffer.from(JSON.stringify(notice)))
    const r = await search(insc.endpoint, {
      method: 'POST',
      headers: {
        authorization: autorizacaoVapid(insc.endpoint, k, contact),
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        ttl: '3600',
        urgency: 'high',
      },
      body: body,
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })
    if (r.status === 404 || r.status === 410) return 'expirada'
    return r.ok ? 'enviado' : 'falhou'
  } catch {
    return 'falhou'
  }
}
