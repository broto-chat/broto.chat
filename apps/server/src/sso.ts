import type { webcrypto } from 'node:crypto'
import { Failure } from './failure'

type JsonWebKey = webcrypto.JsonWebKey

export interface Descoberta {
  issuer: string
  authorization_endpoint: string
  token_endpoint: string
  jwks_uri: string
}

type Search = (url: string, init?: RequestInit) => Promise<Response>

const cacheDescoberta = new Map<string, { d: Descoberta; ate: number }>()
const cacheKeys = new Map<string, { chaves: JsonWebKey[]; ate: number }>()

export async function discover(issuer: string, search: Search = fetch): Promise<Descoberta> {
  const base = issuer.replace(/\/+$/, '')
  const c = cacheDescoberta.get(base)
  if (c && c.ate > Date.now()) return c.d
  const r = await search(`${base}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(8000) })
  if (!r.ok) throw new Failure('the issuer answered {status} on discovery', { status: r.status })
  const d = (await r.json()) as Descoberta
  for (const k of ['issuer', 'authorization_endpoint', 'token_endpoint', 'jwks_uri'] as const)
    if (typeof d[k] !== 'string' || !d[k])
      throw new Failure('the issuer discovery has no {field}', { field: k })
  cacheDescoberta.set(base, { d, ate: Date.now() + 3_600_000 })
  return d
}

async function keysOf(uri: string, search: Search, force = false): Promise<JsonWebKey[]> {
  const c = cacheKeys.get(uri)
  if (!force && c && c.ate > Date.now()) return c.chaves
  const r = await search(uri, { signal: AbortSignal.timeout(8000) })
  if (!r.ok) throw new Failure('the issuer keys answered {status}', { status: r.status })
  const keys = ((await r.json()) as { keys?: JsonWebKey[] }).keys ?? []
  cacheKeys.set(uri, { chaves: keys, ate: Date.now() + 3_600_000 })
  return keys
}

const b64 = (s: string) => Buffer.from(s, 'base64url')
export const random = (n = 32) => Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString('base64url')

export async function pkce() {
  const verifier = random(48)
  const challenge = Buffer.from(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)),
  ).toString('base64url')
  return { verificador: verifier, desafio: challenge }
}

export interface Reivindicacoes {
  iss: string
  aud: string | string[]
  sub: string
  exp: number
  iat?: number
  nonce?: string
  email?: string
  email_verified?: boolean | string
  name?: string
  preferred_username?: string
  groups?: string[]
  roles?: string[]
}

export async function verifyIdToken(
  token: string,
  o: { descoberta: Descoberta; clienteId: string; nonce: string; busca?: Search; agora?: number },
): Promise<Reivindicacoes> {
  const [h, p, s] = token.split('.')
  if (!h || !p || !s) throw new Failure('malformed id_token')
  const cab = JSON.parse(b64(h).toString()) as { alg?: string; kid?: string }
  const algs: Record<
    string,
    {
      importa: webcrypto.RsaHashedImportParams | webcrypto.EcKeyImportParams
      verifica: webcrypto.AlgorithmIdentifier | webcrypto.EcdsaParams
    }
  > = {
    RS256: {
      importa: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      verifica: { name: 'RSASSA-PKCS1-v1_5' },
    },
    ES256: { importa: { name: 'ECDSA', namedCurve: 'P-256' }, verifica: { name: 'ECDSA', hash: 'SHA-256' } },
  }
  const alg = algs[cab.alg ?? '']
  if (!alg)
    throw new Failure('signature {algorithm} not accepted (use RS256 or ES256)', { algorithm: cab.alg ?? '' })
  const search = o.busca ?? fetch
  const find = (ks: JsonWebKey[]) =>
    ks.find((k) => (k as { kid?: string }).kid === cab.kid) ?? (ks.length === 1 ? ks[0] : undefined)
  let jwk = find(await keysOf(o.descoberta.jwks_uri, search))
  if (!jwk) jwk = find(await keysOf(o.descoberta.jwks_uri, search, true))
  if (!jwk) throw new Failure('id_token key not found at the issuer')
  const { alg: _a, key_ops: _k, use: _u, ...limpa } = jwk
  const key = await crypto.subtle.importKey('jwk', limpa, alg.importa, false, ['verify'])
  const ok = await crypto.subtle.verify(alg.verifica, key, b64(s), new TextEncoder().encode(`${h}.${p}`))
  if (!ok) throw new Failure('id_token signature does not match')
  const r = JSON.parse(b64(p).toString()) as Reivindicacoes
  const now = Math.floor((o.agora ?? Date.now()) / 1000)
  if (r.iss !== o.descoberta.issuer) throw new Failure('id_token from another issuer')
  const aud = Array.isArray(r.aud) ? r.aud : [r.aud]
  if (!aud.includes(o.clienteId)) throw new Failure('id_token for another client')
  if (typeof r.exp !== 'number' || r.exp < now - 60) throw new Failure('expired id_token')
  if (r.nonce !== o.nonce) throw new Failure('id_token nonce does not match')
  if (!r.email) throw new Failure('the provider did not send the email (request the email scope)')
  if (r.email_verified !== true && r.email_verified !== 'true')
    throw new Failure('email not verified at the provider')
  return r
}

export interface PendingEntry {
  workspaceId: string
  verificador: string
  nonce: string
  pessoaId?: string
  ate: number
}

export class PendingStore {
  private readonly m = new Map<string, PendingEntry>()
  save(p: Omit<PendingEntry, 'ate'>) {
    const state = random(24)
    this.m.set(state, { ...p, ate: Date.now() + 10 * 60_000 })
    if (this.m.size > 5000) for (const [k, v] of this.m) if (v.ate < Date.now()) this.m.delete(k)
    return state
  }
  get(state: string) {
    const p = this.m.get(state)
    this.m.delete(state)
    return p && p.ate > Date.now() ? p : null
  }
}

export const domainOf = (email: string) => email.split('@')[1]?.toLowerCase().trim() ?? ''
