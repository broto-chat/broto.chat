import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { redact } from '@broto/tipos'
import type { MiddlewareHandler } from 'hono'

export type Nivel = 'debug' | 'info' | 'warn' | 'error'
const ORDEM: Record<Nivel, number> = { debug: 0, info: 1, warn: 2, error: 3 }

const CAMPO_SENSIVEL = /(senha|password|passwd|secret|segredo|token|authorization|cookie|api[_-]?key)/i

export function limpa(valor: unknown, profundidade = 0): unknown {
  if (typeof valor === 'string') return redact(valor)
  if (valor === null || typeof valor !== 'object') return valor
  if (profundidade > 5) return '[fundo]'
  if (valor instanceof Error) return redact(valor.stack ?? `${valor.name}: ${valor.message}`)
  if (Array.isArray(valor)) return valor.map((v) => limpa(v, profundidade + 1))
  const saida: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(valor))
    saida[k] = CAMPO_SENSIVEL.test(k) ? '[oculto]' : limpa(v, profundidade + 1)
  return saida
}

export interface Log {
  debug(msg: string, campos?: Record<string, unknown>): void
  info(msg: string, campos?: Record<string, unknown>): void
  warn(msg: string, campos?: Record<string, unknown>): void
  error(msg: string, campos?: Record<string, unknown>): void
}

export function criaLog(
  nivel: Nivel,
  formato: 'json' | 'texto',
  saida: (linha: string) => void = (l) => process.stdout.write(`${l}\n`),
): Log {
  const grava = (n: Nivel, msg: string, campos: Record<string, unknown> = {}) => {
    if (ORDEM[n] < ORDEM[nivel]) return
    const limpos = limpa(campos) as Record<string, unknown>
    const m = redact(msg)
    if (formato === 'json') {
      saida(JSON.stringify({ ts: new Date().toISOString(), nivel: n, msg: m, ...limpos }))
      return
    }
    const extra = Object.entries(limpos)
      .map(([k, v]) => `${umaLinha(k)}=${umaLinha(typeof v === 'string' ? v : JSON.stringify(v))}`)
      .join(' ')
    saida(`${new Date().toISOString()} ${n.toUpperCase()} ${umaLinha(m)}${extra ? ` ${extra}` : ''}`)
  }
  return {
    debug: (m, c) => grava('debug', m, c),
    info: (m, c) => grava('info', m, c),
    warn: (m, c) => grava('warn', m, c),
    error: (m, c) => grava('error', m, c),
  }
}

export class Metricas {
  private pedidos = new Map<string, number>()
  private duracaoMs = new Map<string, number>()
  readonly inicio = Date.now()

  registra(metodo: string, rota: string, status: number, ms: number) {
    const chave = `${metodo}\t${rota}\t${Math.floor(status / 100)}xx`
    this.pedidos.set(chave, (this.pedidos.get(chave) ?? 0) + 1)
    this.duracaoMs.set(chave, (this.duracaoMs.get(chave) ?? 0) + ms)
  }

  texto(): string {
    const esc = (s: string) => s.replace(/[\\"\n]/g, '_')
    const linhas = [
      '# HELP broto_pedidos_total HTTP requests by method, route and status class.',
      '# TYPE broto_pedidos_total counter',
    ]
    for (const [k, n] of this.pedidos) {
      const [m = '', r = '', s = ''] = k.split('\t')
      linhas.push(`broto_pedidos_total{metodo="${esc(m)}",rota="${esc(r)}",status="${s}"} ${n}`)
    }
    linhas.push(
      '# HELP broto_pedidos_duracao_ms_total Sum of request durations, in ms.',
      '# TYPE broto_pedidos_duracao_ms_total counter',
    )
    for (const [k, ms] of this.duracaoMs) {
      const [m = '', r = '', s = ''] = k.split('\t')
      linhas.push(
        `broto_pedidos_duracao_ms_total{metodo="${esc(m)}",rota="${esc(r)}",status="${s}"} ${Math.round(ms)}`,
      )
    }
    linhas.push(
      '# HELP broto_ativo_segundos Time since the server started.',
      '# TYPE broto_ativo_segundos gauge',
      `broto_ativo_segundos ${Math.round((Date.now() - this.inicio) / 1000)}`,
    )
    return `${linhas.join('\n')}\n`
  }
}

const SEGREDO_NO_CAMINHO =
  /\/(trigger|invite|gatilho|convite)\/[^/]+|\/mcp\/(?:person|pessoa)\/[^/]+|\/mcp\/(?!(?:person|pessoa)(?:\/|$))[^/]+/g

export const caminhoSeguro = (caminho: string) =>
  redact(
    caminho.replace(SEGREDO_NO_CAMINHO, (trecho) => {
      const partes = trecho.split('/')
      return `/${partes.slice(1, -1).join('/')}/[oculto]`
    }),
  )

const umaLinha = (s: string) => s.replace(/\r/g, '\\r').replace(/\n/g, '\\n')

const METODOS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])

export function observa(log: Log, metricas: Metricas): MiddlewareHandler {
  return async (c, next) => {
    const entrada = c.req.header('x-request-id')
    const id = entrada && /^[\w.-]{8,64}$/.test(entrada) ? entrada : randomUUID()
    c.header('X-Request-Id', id)
    const t0 = performance.now()
    await next()
    const ms = performance.now() - t0
    const caminho = caminhoSeguro(new URL(c.req.url).pathname)
    const rota = c.req.routePath && c.req.routePath !== '/*' ? caminhoSeguro(c.req.routePath) : 'outra'
    const status = c.res.status
    metricas.registra(METODOS.has(c.req.method) ? c.req.method : 'outro', rota, status, ms)
    if (caminho === '/api/health' || (caminho === '/api/metrics' && status < 400)) return
    const n: Nivel = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info'
    log[n]('pedido', { id, metodo: c.req.method, caminho, status, ms: Math.round(ms) })
  }
}

export function tokenMetricasCerto(
  esperado: string | undefined,
  c: { req: { header(n: string): string | undefined } },
) {
  const dado = c.req.header('authorization')?.match(/^Bearer (.+)$/)?.[1] ?? ''
  if (!esperado) return false
  const hash = (x: string) => createHash('sha256').update(x).digest()
  return timingSafeEqual(hash(dado), hash(esperado))
}

export type OrigemErro = 'servidor' | 'web' | 'maquina'

export interface RegistroErro {
  ts: string
  primeiraVez: string
  origem: OrigemErro
  tipo: string
  mensagem: string
  pilha?: string
  onde?: string
  vezes: number
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const PASTA_PESSOAL = /(\/Users\/|\/home\/|[A-Za-z]:\\+Users\\+)[^/\\\s:'"`)]+/gi
const ENTRE_ASPAS = /(["'`“‘])([^"'`”’\n]*)(["'`”’])/g
const NOME_DE_CODIGO = /^[\w.$@/:-]{0,60}$/

export function semDadosPessoais(texto: string, max = 4000): string {
  const limpo = redact(texto)
    .replace(EMAIL, '[e-mail]')
    .replace(PASTA_PESSOAL, '$1[pessoa]')
    .replace(ENTRE_ASPAS, (todo, a: string, dentro: string, f: string) =>
      NOME_DE_CODIGO.test(dentro) ? todo : `${a}[texto]${f}`,
    )
  return limpo.length > max ? `${limpo.slice(0, max)}…` : limpo
}

export class RegistroErros {
  private porWs = new Map<string, Map<string, RegistroErro>>()

  constructor(
    private readonly maximoPorWorkspace = 100,
    private readonly maxWorkspaces = 500,
  ) {}

  registra(origem: OrigemErro, erro: unknown, onde?: string, workspace?: string): RegistroErro {
    const e =
      erro instanceof Error
        ? { tipo: erro.name, mensagem: erro.message, pilha: erro.stack }
        : typeof erro === 'object' && erro !== null
          ? (erro as { tipo?: unknown; mensagem?: unknown; pilha?: unknown })
          : { mensagem: String(erro) }
    const tipo = semDadosPessoais(String(e.tipo ?? 'Error'), 80)
    const mensagem = semDadosPessoais(String(e.mensagem ?? ''), 500)
    const pilha = typeof e.pilha === 'string' ? semDadosPessoais(e.pilha) : undefined
    const local = onde ? semDadosPessoais(onde, 200) : undefined
    const balde = workspace ?? ''
    let itens = this.porWs.get(balde)
    if (itens) this.porWs.delete(balde)
    else itens = new Map()
    this.porWs.set(balde, itens)
    while (this.porWs.size > this.maxWorkspaces) {
      const velho = this.porWs.keys().next().value
      if (velho === undefined) break
      this.porWs.delete(velho)
    }
    const chave = `${origem}\t${tipo}\t${mensagem}\t${local ?? ''}`
    const agora = new Date().toISOString()
    const antes = itens.get(chave)
    if (antes) {
      itens.delete(chave)
      const novo = { ...antes, ts: agora, vezes: antes.vezes + 1 }
      itens.set(chave, novo)
      return novo
    }
    const novo: RegistroErro = {
      ts: agora,
      primeiraVez: agora,
      origem,
      tipo,
      mensagem,
      ...(pilha ? { pilha } : {}),
      ...(local ? { onde: local } : {}),
      vezes: 1,
    }
    itens.set(chave, novo)
    while (itens.size > this.maximoPorWorkspace) {
      const primeiro = itens.keys().next().value
      if (primeiro === undefined) break
      itens.delete(primeiro)
    }
    return novo
  }

  lista(workspace?: string): RegistroErro[] {
    return [...(this.porWs.get(workspace ?? '')?.values() ?? [])].reverse()
  }

  relatorio(versao: string, workspace: string) {
    return {
      app: 'broto.chat',
      versao,
      geradoEm: new Date().toISOString(),
      sistema: { so: process.platform, arquitetura: process.arch },
      erros: this.lista(workspace),
    }
  }
}
