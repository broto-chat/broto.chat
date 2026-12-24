import { z } from 'zod'
import raiz from '../../../package.json'

export const VERSAO: string = raiz.version

declare const __BROTO_BUILD__: { commit?: string; data?: string } | undefined

export type InfoBuild = { commit: string; data: string }

export function infoDoBuild(
  env: Record<string, string | undefined> = process.env,
  embutido: { commit?: string; data?: string } | undefined = typeof __BROTO_BUILD__ === 'undefined'
    ? undefined
    : __BROTO_BUILD__,
): InfoBuild | null {
  const commit = (embutido?.commit || env.BROTO_BUILD_COMMIT || '').trim()
  const data = new Date(embutido?.data || env.BROTO_BUILD_DATA || '')
  if (!/^[0-9a-f]{7,40}$/i.test(commit) || Number.isNaN(data.getTime())) return null
  return { commit: commit.slice(0, 7).toLowerCase(), data: data.toISOString() }
}

export const esquema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default('0.0.0.0'),
  APP_TOKEN: z.string().min(32).optional(),
  PUBLIC_URL: z.url().default('http://localhost:3000'),
  ENDERECO_INTERNO: z.url().optional(),
  CANAL: z.enum(['estavel', 'beta']).default('estavel'),
  DATA_DIR: z.string().default('.broto'),
  BROTO_SECRET: z.string().min(32).optional(),
  BROTO_SECRET_NOVO: z.string().min(32).optional(),
  MAQUINA_BIN: z.string().optional(),
  MAQUINA_ESPERA_S: z.coerce.number().int().min(0).max(1800).default(120),
  WEB_DIR: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_BASE_URL: z.url().optional(),
  VOZ_URL: z.url().optional(),
  VOZ_API_KEY: z.string().optional(),
  VOZ_MODELO: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  OLLAMA_URL: z.url().default('http://localhost:11434'),
  CLAUDE_BIN: z.string().default('claude'),
  CODEX_BIN: z.string().default('codex'),
  SMTP_URL: z
    .string()
    .regex(/^smtps?:\/\//, 'use smtp:// or smtps://')
    .optional(),
  AUDITORIA_WEBHOOK_URL: z.url().optional(),
  SMTP_DE: z.string().default('broto.chat <naoresponda@broto.chat>'),
  TRUST_PROXY: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  LOG_NIVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  LOG_FORMATO: z.enum(['json', 'texto']).default('texto'),
  METRICAS_TOKEN: z.string().min(32, 'needs at least 32 characters').optional(),
  LIMITE_TENTATIVAS: z.coerce.number().int().positive().default(10),
  LIMITE_JANELA_S: z.coerce.number().int().positive().default(900),
  MAX_CONTAS_IA: z.coerce.number().int().positive().default(50),
  CONTAS_IA_REDE_PRIVADA: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  CONEXOES_REDE_INTERNA: z
    .string()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean),
    ),
  ENTRAR_NESTE_COMPUTADOR: z.enum(['ligado', 'desligado']).default('desligado'),
  CONEXOES_STDIO: z.enum(['ligado', 'desligado']).optional(),
  BROTO_INSTALACAO: z.enum(['vps', 'docker']).optional(),
  MEMORIA_EMBEDDINGS: z.enum(['ligado', 'desligado']).default('desligado'),
  MEMORIA_EMBEDDING_MODELO: z.string().default('nomic-embed-text'),
  CADASTRO_ABERTO: z.enum(['true', 'false']).optional(),
  EXECUCOES_SIMULTANEAS: z.coerce.number().int().min(1).max(200).optional(),
  COMANDO_TIMEOUT_S: z.coerce.number().int().min(1).max(600).default(60),
  COMANDO_MAX_SAIDA_KB: z.coerce.number().int().min(1).max(10_240).default(256),
  PROVEDOR_REPETICOES: z.coerce.number().int().min(0).max(10).default(2),
  PROVEDOR_RECUO_MS: z.coerce.number().int().min(0).max(600_000).default(1000),
  PROVEDOR_RECUO_MAX_MS: z.coerce.number().int().min(0).max(600_000).default(30_000),
  FERRAMENTAS_LIMITE: z.coerce.number().int().min(0).max(10_000).default(60),
  AGENDADOR_MS: z.coerce.number().int().positive().default(30_000),
})

export type Config = z.infer<typeof esquema>

function mensagem(i: z.core.$ZodIssue): string {
  switch (i.code) {
    case 'invalid_type':
      return `invalid value, expected ${tipoEn(i.expected)}`
    case 'too_small':
      return i.origin === 'string'
        ? `needs at least ${i.minimum} characters`
        : `must be greater than or equal to ${i.minimum}`
    case 'invalid_format':
      if (i.format === 'url') return 'must be a full address (e.g. https://example.com)'
      return i.format === 'regex' ? i.message : 'invalid format'
    case 'invalid_value':
      return `use one of these values: ${i.values.map(String).join(', ')}`
    default:
      return i.message
  }
}

function tipoEn(t: string): string {
  return t === 'number' ? 'a number' : t === 'int' ? 'an integer' : 'text'
}

export function descreveErros(erro: z.ZodError): string {
  return erro.issues.map((i) => `- ${i.path.join('.') || 'config'}: ${mensagem(i)}`).join('\n')
}

export function enderecoLocal(url: string): boolean {
  let h: string
  try {
    h = new URL(url).hostname
  } catch {
    return false
  }
  if (h === 'localhost' || h.endsWith('.local') || h === '[::1]') return true
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
  if (!m) return false
  const [a, b, c, d] = m.slice(1).map(Number) as [number, number, number, number]
  if ([a, b, c, d].some((n) => n > 255)) return false
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)
}

export function cadastroAberto(c: Pick<Config, 'CADASTRO_ABERTO' | 'PUBLIC_URL'>): boolean {
  return c.CADASTRO_ABERTO ? c.CADASTRO_ABERTO === 'true' : enderecoLocal(c.PUBLIC_URL)
}

export function soEsteComputador(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase()
  return h === 'localhost' || h === '::1' || /^127(\.\d{1,3}){3}$/.test(h)
}

export function conexoesStdio(c: Pick<Config, 'CONEXOES_STDIO' | 'HOST' | 'PUBLIC_URL'>): boolean {
  if (c.CONEXOES_STDIO) return c.CONEXOES_STDIO === 'ligado'
  let publico: string
  try {
    publico = new URL(c.PUBLIC_URL).hostname
  } catch {
    return false
  }
  return soEsteComputador(c.HOST) && soEsteComputador(publico)
}

let cache: Config | undefined

export function config(env: Record<string, string | undefined> = process.env): Config {
  if (cache && env === process.env) return cache
  const lido = esquema.safeParse(env)
  if (!lido.success) {
    throw new Error(`Invalid configuration:\n${descreveErros(lido.error)}`)
  }
  if (env === process.env) cache = lido.data
  return lido.data
}

export {
  MINIMUM_VERSION_APP as VERSAO_MINIMA_APP,
  MINIMUM_VERSION_SERVER as VERSAO_MINIMA_SERVIDOR,
} from '@broto/tipos/versions'

export function execucoesSimultaneas(configurado: number | undefined, memoriaBytes: number): number {
  if (configurado) return configurado
  return Math.min(50, Math.max(4, Math.floor((memoriaBytes / 1024 ** 3) * 2)))
}

export function ambienteDoProcesso(
  tirar: readonly string[],
  por: Record<string, string>,
): Record<string, string | undefined> {
  const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !tirar.includes(k)))
  return { ...base, ...por }
}

export const provedoresDoMotor = (c: Pick<Config, 'OLLAMA_URL' | 'CLAUDE_BIN' | 'CODEX_BIN'>) => ({
  ollamaUrl: c.OLLAMA_URL,
  claudeBin: c.CLAUDE_BIN,
  codexBin: c.CODEX_BIN,
})

export * from './codex'
