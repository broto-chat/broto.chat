import type { Db } from '@broto/db'
import type { Id, Person } from '@broto/types'
import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'

export const COOKIE = 'broto_sessao'
const DURATION = 30 * 24 * 3600_000

export const hash = (token: string) => new Bun.CryptoHasher('sha256').update(token).digest('hex')

export async function hashPassword(password: string) {
  return Bun.password.hash(password)
}

export async function checkPassword(password: string, h: string) {
  return Bun.password.verify(password, h).catch(() => false)
}

export function browserName(ua: string) {
  const nav = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Navegador'
  const only = /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac OS X/.test(ua)
        ? 'macOS'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Linux/.test(ua)
            ? 'Linux'
            : ''
  return only ? `${nav} no ${only}` : nav
}

export function openSession(
  c: Context,
  db: Db,
  person: Person,
  safe: boolean,
  options: { duracaoMs?: number; nome?: string } = {},
) {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
  db.createSession(
    hash(token),
    person.id,
    options.duracaoMs ?? DURATION,
    'browser',
    options.nome ?? browserName(c.req.header('user-agent') ?? ''),
  )
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: safe,
    path: '/',
    maxAge: (options.duracaoMs ?? DURATION) / 1000,
  })
}

export function openAppSession(db: Db, person: Person, durationMs: number, name: string) {
  const token = `brs_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')}`
  db.createSession(hash(token), person.id, durationMs, 'browser', name)
  return token
}

const appSession = (c: Context) => c.req.header('authorization')?.match(/^Bearer (brs_[\w-]+)$/)?.[1]

export function requestPerson(c: Context, db: Db): Person | null {
  const portador = c.req.header('authorization')?.match(/^Bearer (brt_[\w-]+)$/)?.[1]
  if (portador) return db.sessionPerson(hash(portador), 'token')
  const fromApp = appSession(c)
  if (fromApp) return db.sessionPerson(hash(fromApp))
  const token = getCookie(c, COOKIE)
  return token ? db.sessionPerson(hash(token)) : null
}

export function closeSession(c: Context, db: Db) {
  const fromApp = appSession(c)
  if (fromApp) db.deleteSession(hash(fromApp))
  const token = getCookie(c, COOKIE)
  if (token) db.deleteSession(hash(token))
  deleteCookie(c, COOKIE, { path: '/' })
}

export function newPersonalToken() {
  return `brt_${Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url')}`
}

export const hashOfToken = hash

export function sessionHash(c: Context) {
  const token = appSession(c) ?? getCookie(c, COOKIE)
  return token ? hash(token) : null
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function newTotpSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(20))
  let bits = ''
  for (const b of bytes) bits += b.toString(2).padStart(8, '0')
  let s = ''
  for (let i = 0; i + 5 <= bits.length; i += 5) s += B32[Number.parseInt(bits.slice(i, i + 5), 2)]
  return s
}

function base32(s: string) {
  let bits = ''
  for (const c of s.replace(/=+$/, '').toUpperCase()) {
    const v = B32.indexOf(c)
    if (v < 0) continue
    bits += v.toString(2).padStart(5, '0')
  }
  const out = new Uint8Array(Math.floor(bits.length / 8))
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(bits.slice(i * 8, i * 8 + 8), 2)
  return out
}

export function totpCode(secret: string, t = Date.now()) {
  const step = Math.floor(t / 30_000)
  const msg = new Uint8Array(8)
  new DataView(msg.buffer).setBigUint64(0, BigInt(step))
  const h = new Bun.CryptoHasher('sha1', base32(secret)).update(msg).digest()
  const o = (h[h.length - 1] ?? 0) & 0xf
  const n = (((h[o] ?? 0) & 0x7f) << 24) | ((h[o + 1] ?? 0) << 16) | ((h[o + 2] ?? 0) << 8) | (h[o + 3] ?? 0)
  return String(n % 1_000_000).padStart(6, '0')
}

export function totpStep(secret: string, code: string, t = Date.now(), last: number | null = null) {
  const c = code.replace(/\s/g, '')
  if (!/^\d{6}$/.test(c)) return null
  const now = Math.floor(t / 30_000)
  for (const step of [now - 1, now, now + 1]) {
    if (last !== null && step <= last) continue
    if (totpCode(secret, step * 30_000) === c) return step
  }
  return null
}

export function checkTotp(secret: string, code: string, t = Date.now()) {
  return totpStep(secret, code, t) !== null
}

export function linkTotp(secret: string, email: string) {
  return `otpauth://totp/broto.chat:${encodeURIComponent(email)}?secret=${secret}&issuer=broto.chat`
}

export function isServerOwner(db: Db, personId: Id): boolean {
  const first = db.allWorkspaces().sort((a, b) => a.criadoEm - b.criadoEm)[0]
  return !!first && db.role(first.id, personId) === 'owner'
}
