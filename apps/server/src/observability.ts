import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { redact } from '@broto/types'
import type { MiddlewareHandler } from 'hono'

export type Level = 'debug' | 'info' | 'warn' | 'error'
const ORDER: Record<Level, number> = { debug: 0, info: 1, warn: 2, error: 3 }

const SENSITIVE_FIELD = /(senha|password|passwd|secret|segredo|token|authorization|cookie|api[_-]?key)/i

export function clear(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return redact(value)
  if (value === null || typeof value !== 'object') return value
  if (depth > 5) return '[fundo]'
  if (value instanceof Error) return redact(value.stack ?? `${value.name}: ${value.message}`)
  if (Array.isArray(value)) return value.map((v) => clear(v, depth + 1))
  const output: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value))
    output[k] = SENSITIVE_FIELD.test(k) ? '[oculto]' : clear(v, depth + 1)
  return output
}

export interface Log {
  debug(msg: string, fields?: Record<string, unknown>): void
  info(msg: string, fields?: Record<string, unknown>): void
  warn(msg: string, fields?: Record<string, unknown>): void
  error(msg: string, fields?: Record<string, unknown>): void
}

export function createLog(
  level: Level,
  format: 'json' | 'texto',
  output: (line: string) => void = (l) => process.stdout.write(`${l}\n`),
): Log {
  const record = (n: Level, msg: string, fields: Record<string, unknown> = {}) => {
    if (ORDER[n] < ORDER[level]) return
    const clean = clear(fields) as Record<string, unknown>
    const m = redact(msg)
    if (format === 'json') {
      output(JSON.stringify({ ts: new Date().toISOString(), nivel: n, msg: m, ...clean }))
      return
    }
    const extra = Object.entries(clean)
      .map(([k, v]) => `${singleLine(k)}=${singleLine(typeof v === 'string' ? v : JSON.stringify(v))}`)
      .join(' ')
    output(`${new Date().toISOString()} ${n.toUpperCase()} ${singleLine(m)}${extra ? ` ${extra}` : ''}`)
  }
  return {
    debug: (m, c) => record('debug', m, c),
    info: (m, c) => record('info', m, c),
    warn: (m, c) => record('warn', m, c),
    error: (m, c) => record('error', m, c),
  }
}

export class Metricas {
  private pedidos = new Map<string, number>()
  private duracaoMs = new Map<string, number>()
  readonly inicio = Date.now()

  register(method: string, route: string, status: number, ms: number) {
    const key = `${method}\t${route}\t${Math.floor(status / 100)}xx`
    this.pedidos.set(key, (this.pedidos.get(key) ?? 0) + 1)
    this.duracaoMs.set(key, (this.duracaoMs.get(key) ?? 0) + ms)
  }

  text(): string {
    const esc = (s: string) => s.replace(/[\\"\n]/g, '_')
    const lines = [
      '# HELP broto_pedidos_total HTTP requests by method, route and status class.',
      '# TYPE broto_pedidos_total counter',
    ]
    for (const [k, n] of this.pedidos) {
      const [m = '', r = '', s = ''] = k.split('\t')
      lines.push(`broto_pedidos_total{metodo="${esc(m)}",rota="${esc(r)}",status="${s}"} ${n}`)
    }
    lines.push(
      '# HELP broto_pedidos_duracao_ms_total Sum of request durations, in ms.',
      '# TYPE broto_pedidos_duracao_ms_total counter',
    )
    for (const [k, ms] of this.duracaoMs) {
      const [m = '', r = '', s = ''] = k.split('\t')
      lines.push(
        `broto_pedidos_duracao_ms_total{metodo="${esc(m)}",rota="${esc(r)}",status="${s}"} ${Math.round(ms)}`,
      )
    }
    lines.push(
      '# HELP broto_ativo_segundos Time since the server started.',
      '# TYPE broto_ativo_segundos gauge',
      `broto_ativo_segundos ${Math.round((Date.now() - this.inicio) / 1000)}`,
    )
    return `${lines.join('\n')}\n`
  }
}

const PATH_SECRET =
  /\/(trigger|invite|gatilho|convite)\/[^/]+|\/mcp\/(?:person|pessoa)\/[^/]+|\/mcp\/(?!(?:person|pessoa)(?:\/|$))[^/]+/g

export const safePath = (path: string) =>
  redact(
    path.replace(PATH_SECRET, (snippet) => {
      const parts = snippet.split('/')
      return `/${parts.slice(1, -1).join('/')}/[oculto]`
    }),
  )

const singleLine = (s: string) => s.replace(/\r/g, '\\r').replace(/\n/g, '\\n')

const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])

export function observe(log: Log, metricas: Metricas): MiddlewareHandler {
  return async (c, next) => {
    const input = c.req.header('x-request-id')
    const id = input && /^[\w.-]{8,64}$/.test(input) ? input : randomUUID()
    c.header('X-Request-Id', id)
    const t0 = performance.now()
    await next()
    const ms = performance.now() - t0
    const path = safePath(new URL(c.req.url).pathname)
    const route = c.req.routePath && c.req.routePath !== '/*' ? safePath(c.req.routePath) : 'outra'
    const status = c.res.status
    metricas.register(METHODS.has(c.req.method) ? c.req.method : 'outro', route, status, ms)
    if (path === '/api/health' || (path === '/api/metrics' && status < 400)) return
    const n: Level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info'
    log[n]('pedido', { id, metodo: c.req.method, caminho: path, status, ms: Math.round(ms) })
  }
}

export function tokenMetricasCerto(
  expected: string | undefined,
  c: { req: { header(n: string): string | undefined } },
) {
  const data = c.req.header('authorization')?.match(/^Bearer (.+)$/)?.[1] ?? ''
  if (!expected) return false
  const hash = (x: string) => createHash('sha256').update(x).digest()
  return timingSafeEqual(hash(data), hash(expected))
}

export type ErrorOrigin = 'servidor' | 'web' | 'maquina'

export interface ErrorEntry {
  ts: string
  primeiraVez: string
  origem: ErrorOrigin
  tipo: string
  mensagem: string
  pilha?: string
  onde?: string
  vezes: number
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const PERSONAL_FOLDER = /(\/Users\/|\/home\/|[A-Za-z]:\\+Users\\+)[^/\\\s:'"`)]+/gi
const BETWEEN_QUOTES = /(["'`“‘])([^"'`”’\n]*)(["'`”’])/g
const CODE_NAME = /^[\w.$@/:-]{0,60}$/

export function withoutPersonalData(text: string, max = 4000): string {
  const clean = redact(text)
    .replace(EMAIL, '[e-mail]')
    .replace(PERSONAL_FOLDER, '$1[pessoa]')
    .replace(BETWEEN_QUOTES, (every, a: string, inside: string, f: string) =>
      CODE_NAME.test(inside) ? every : `${a}[texto]${f}`,
    )
  return clean.length > max ? `${clean.slice(0, max)}…` : clean
}

export class ErrorLog {
  private porWs = new Map<string, Map<string, ErrorEntry>>()

  constructor(
    private readonly maximoPorWorkspace = 100,
    private readonly maxWorkspaces = 500,
  ) {}

  register(origin: ErrorOrigin, error: unknown, where?: string, workspace?: string): ErrorEntry {
    const e =
      error instanceof Error
        ? { tipo: error.name, mensagem: error.message, pilha: error.stack }
        : typeof error === 'object' && error !== null
          ? (error as { tipo?: unknown; mensagem?: unknown; pilha?: unknown })
          : { mensagem: String(error) }
    const type = withoutPersonalData(String(e.tipo ?? 'Error'), 80)
    const message = withoutPersonalData(String(e.mensagem ?? ''), 500)
    const stackTrace = typeof e.pilha === 'string' ? withoutPersonalData(e.pilha) : undefined
    const local = where ? withoutPersonalData(where, 200) : undefined
    const balde = workspace ?? ''
    let items = this.porWs.get(balde)
    if (items) this.porWs.delete(balde)
    else items = new Map()
    this.porWs.set(balde, items)
    while (this.porWs.size > this.maxWorkspaces) {
      const old = this.porWs.keys().next().value
      if (old === undefined) break
      this.porWs.delete(old)
    }
    const key = `${origin}\t${type}\t${message}\t${local ?? ''}`
    const now = new Date().toISOString()
    const before = items.get(key)
    if (before) {
      items.delete(key)
      const fresh = { ...before, ts: now, vezes: before.vezes + 1 }
      items.set(key, fresh)
      return fresh
    }
    const fresh: ErrorEntry = {
      ts: now,
      primeiraVez: now,
      origem: origin,
      tipo: type,
      mensagem: message,
      ...(stackTrace ? { pilha: stackTrace } : {}),
      ...(local ? { onde: local } : {}),
      vezes: 1,
    }
    items.set(key, fresh)
    while (items.size > this.maximoPorWorkspace) {
      const first = items.keys().next().value
      if (first === undefined) break
      items.delete(first)
    }
    return fresh
  }

  list(workspace?: string): ErrorEntry[] {
    return [...(this.porWs.get(workspace ?? '')?.values() ?? [])].reverse()
  }

  report(version: string, workspace: string) {
    return {
      app: 'broto.chat',
      versao: version,
      geradoEm: new Date().toISOString(),
      sistema: { so: process.platform, arquitetura: process.arch },
      erros: this.list(workspace),
    }
  }
}
