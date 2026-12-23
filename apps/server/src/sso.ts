import type { webcrypto } from 'node:crypto'
import { Falha } from './falha'

type JsonWebKey = webcrypto.JsonWebKey

export interface Descoberta {
  issuer: string
  authorization_endpoint: string
  token_endpoint: string
  jwks_uri: string
}

type Busca = (url: string, init?: RequestInit) => Promise<Response>

const cacheDescoberta = new Map<string, { d: Descoberta; ate: number }>()
const cacheChaves = new Map<string, { chaves: JsonWebKey[]; ate: number }>()

export async function descobre(emissor: string, busca: Busca = fetch): Promise<Descoberta> {
  const base = emissor.replace(/\/+$/, '')
  const c = cacheDescoberta.get(base)
  if (c && c.ate > Date.now()) return c.d
  const r = await busca(`${base}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(8000) })
  if (!r.ok) throw new Falha('the issuer answered {status} on discovery', { status: r.status })
  const d = (await r.json()) as Descoberta
  for (const k of ['issuer', 'authorization_endpoint', 'token_endpoint', 'jwks_uri'] as const)
    if (typeof d[k] !== 'string' || !d[k])
      throw new Falha('the issuer discovery has no {field}', { field: k })
  cacheDescoberta.set(base, { d, ate: Date.now() + 3_600_000 })
  return d
}

async function chavesDe(uri: string, busca: Busca, forcar = false): Promise<JsonWebKey[]> {
  const c = cacheChaves.get(uri)
  if (!forcar && c && c.ate > Date.now()) return c.chaves
  const r = await busca(uri, { signal: AbortSignal.timeout(8000) })
  if (!r.ok) throw new Falha('the issuer keys answered {status}', { status: r.status })
  const chaves = ((await r.json()) as { keys?: JsonWebKey[] }).keys ?? []
  cacheChaves.set(uri, { chaves, ate: Date.now() + 3_600_000 })
  return chaves
}

const b64 = (s: string) => Buffer.from(s, 'base64url')
export const aleatorio = (n = 32) =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString('base64url')

export async function pkce() {
  const verificador = aleatorio(48)
  const desafio = Buffer.from(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador)),
  ).toString('base64url')
  return { verificador, desafio }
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

export async function verificaIdToken(
  token: string,
  o: { descoberta: Descoberta; clienteId: string; nonce: string; busca?: Busca; agora?: number },
): Promise<Reivindicacoes> {
  const [h, p, s] = token.split('.')
  if (!h || !p || !s) throw new Falha('malformed id_token')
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
    throw new Falha('signature {algorithm} not accepted (use RS256 or ES256)', { algorithm: cab.alg ?? '' })
  const busca = o.busca ?? fetch
  const acha = (ks: JsonWebKey[]) =>
    ks.find((k) => (k as { kid?: string }).kid === cab.kid) ?? (ks.length === 1 ? ks[0] : undefined)
  let jwk = acha(await chavesDe(o.descoberta.jwks_uri, busca))
  if (!jwk) jwk = acha(await chavesDe(o.descoberta.jwks_uri, busca, true))
  if (!jwk) throw new Falha('id_token key not found at the issuer')
  const { alg: _a, key_ops: _k, use: _u, ...limpa } = jwk
  const chave = await crypto.subtle.importKey('jwk', limpa, alg.importa, false, ['verify'])
  const ok = await crypto.subtle.verify(alg.verifica, chave, b64(s), new TextEncoder().encode(`${h}.${p}`))
  if (!ok) throw new Falha('id_token signature does not match')
  const r = JSON.parse(b64(p).toString()) as Reivindicacoes
  const agora = Math.floor((o.agora ?? Date.now()) / 1000)
  if (r.iss !== o.descoberta.issuer) throw new Falha('id_token from another issuer')
  const aud = Array.isArray(r.aud) ? r.aud : [r.aud]
  if (!aud.includes(o.clienteId)) throw new Falha('id_token for another client')
  if (typeof r.exp !== 'number' || r.exp < agora - 60) throw new Falha('expired id_token')
  if (r.nonce !== o.nonce) throw new Falha('id_token nonce does not match')
  if (!r.email) throw new Falha('the provider did not send the email (request the email scope)')
  if (r.email_verified !== true && r.email_verified !== 'true')
    throw new Falha('email not verified at the provider')
  return r
}

export interface Pendente {
  workspaceId: string
  verificador: string
  nonce: string
  pessoaId?: string
  ate: number
}

export class Pendentes {
  private readonly m = new Map<string, Pendente>()
  guarda(p: Omit<Pendente, 'ate'>) {
    const state = aleatorio(24)
    this.m.set(state, { ...p, ate: Date.now() + 10 * 60_000 })
    if (this.m.size > 5000) for (const [k, v] of this.m) if (v.ate < Date.now()) this.m.delete(k)
    return state
  }
  pega(state: string) {
    const p = this.m.get(state)
    this.m.delete(state)
    return p && p.ate > Date.now() ? p : null
  }
}

export const dominioDe = (email: string) => email.split('@')[1]?.toLowerCase().trim() ?? ''
