import type { Context, MiddlewareHandler } from 'hono'
import { tr } from './http/language'

export class Limitador {
  private falhas = new Map<string, number[]>()
  constructor(
    private max: number,
    private janelaMs: number,
    private agora: () => number = Date.now,
  ) {}

  private prune(key: string): number[] {
    const t = this.agora() - this.janelaMs
    const l = (this.falhas.get(key) ?? []).filter((x) => x > t)
    if (l.length) this.falhas.set(key, l)
    else this.falhas.delete(key)
    return l
  }

  wait(key: string): number {
    const l = this.prune(key)
    if (l.length < this.max) return 0
    return Math.max(1, Math.ceil(((l[0] ?? 0) + this.janelaMs - this.agora()) / 1000))
  }

  failed(key: string) {
    this.prune(key)
    const l = this.falhas.get(key) ?? []
    l.push(this.agora())
    this.falhas.set(key, l)
    if (this.falhas.size > 50_000) this.falhas.delete(this.falhas.keys().next().value as string)
  }

  acertou(key: string) {
    this.falhas.delete(key)
  }
}

export class TotpBlock {
  private m = new Map<string, { n: number; ate: number }>()
  constructor(
    private apos = 5,
    private agora: () => number = Date.now,
  ) {}
  wait(key: string): number {
    const e = this.m.get(key)
    return e && e.ate > this.agora() ? Math.ceil((e.ate - this.agora()) / 1000) : 0
  }
  failed(key: string) {
    const n = (this.m.get(key)?.n ?? 0) + 1
    const until = n >= this.apos ? this.agora() + Math.min(3_600_000, 30_000 * 2 ** (n - this.apos)) : 0
    this.m.set(key, { n, ate: until })
  }
  acertou(key: string) {
    this.m.delete(key)
  }
}

export const rejectWithWait = (c: Context, seconds: number) =>
  c.json({ erro: tr(c, 'Too many attempts. Wait a moment and try again.') }, 429, {
    'Retry-After': String(seconds),
  })

export function requestIp(c: Context, trustProxy: boolean): string {
  if (trustProxy) {
    const xff = c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim()
    if (xff) return xff
    const real = c.req.header('x-real-ip')?.trim()
    if (real) return real
  }
  return (c.env as { ip?: string } | undefined)?.ip ?? 'local'
}

export function limitByIp(l: Limitador, ip: (c: Context) => string, countAll = false): MiddlewareHandler {
  return async (c, next) => {
    const key = ip(c)
    const e = l.wait(key)
    if (e) return rejectWithWait(c, e)
    await next()
    if (countAll || [401, 403, 404].includes(c.res.status)) l.failed(key)
  }
}
