import type { Config } from '@broto/config'
import type { Context } from 'hono'
import { hash } from './auth'

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
const PROXY_HEADERS = [
  'x-forwarded-for',
  'x-forwarded-host',
  'x-real-ip',
  'forwarded',
  'via',
  'cf-connecting-ip',
]
export const TICKET_VALIDITY_MS = 60_000
export const LOCAL_SIGN_IN_DURATION_MS = 8 * 3600_000

export function localSignInEnabled(cfg: Config): boolean {
  const hostLocal = cfg.HOST === '127.0.0.1' || cfg.HOST === '::1' || cfg.HOST === 'localhost'
  return cfg.ENTRAR_NESTE_COMPUTADOR === 'ligado' && hostLocal && Boolean(cfg.APP_TOKEN) && !cfg.TRUST_PROXY
}

export function ownComputerRequest(c: Context): boolean {
  const ip = (c.env as { ip?: string } | undefined)?.ip
  if (!ip || !LOOPBACK.has(ip)) return false
  if (PROXY_HEADERS.some((h) => c.req.header(h) !== undefined)) return false
  const host = (c.req.header('host') ?? '').toLowerCase().replace(/:\d+$/, '')
  return LOCAL_HOSTS.has(host)
}

export class Tickets {
  private m = new Map<string, number>()
  issue(): string {
    const t = `bl_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')}`
    this.clear()
    this.m.set(hash(t), Date.now() + TICKET_VALIDITY_MS)
    return t
  }
  spend(t: string): boolean {
    const h = hash(t)
    const until = this.m.get(h)
    this.m.delete(h)
    return until !== undefined && until > Date.now()
  }
  private clear() {
    const now = Date.now()
    for (const [h, until] of this.m) if (until <= now) this.m.delete(h)
  }
}
