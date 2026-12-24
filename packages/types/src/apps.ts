import { translate } from './i18n'
import type { Id } from './id'
import { withTexts } from './lazyTexts'

export interface Connection {
  id: Id
  workspaceId: Id
  app: string
  nome: string
  slug: string
  transporte: 'http' | 'stdio'
  url: string
  args: string[]
  autenticacao: 'none' | 'token' | 'oauth' | 'github-app'
  estado: 'new' | 'connected' | 'needs-login' | 'error' | 'disconnected'
  erro: string | null
  ferramentas: AppTool[]
  cabecalhos: string[]
  criadoEm: number
  atualizadoEm: number
}

export interface ConnectionUsage {
  id: Id
  conexaoId: Id
  ferramenta: string
  titulo: string
  agenteId: Id
  execucaoId: Id
  conversaId: Id | null
  nivel: 'ler' | 'escrever'
  ok: boolean
  erro: string | null
  duracaoMs: number
  em: number
}

export interface UsageSummary {
  ultimo: number | null
  usos: number
  falhas: number
}

export interface AppTool {
  nome: string
  titulo: string
  descricao: string
  parametros: Record<string, unknown>
  soLeitura: boolean
  destrutiva: boolean
  impressao?: string
  leituraDaPessoa?: boolean
  alterada?: boolean
}

export type AppCategory =
  'trabalho' | 'code' | 'dados' | 'vendas' | 'pagamentos' | 'design' | 'docs' | 'local'

export const APP_CATEGORIES: { id: AppCategory; nome: string }[] = [
  withTexts({ id: 'trabalho' as const }, { nome: 'apps.category.trabalho' }),
  withTexts({ id: 'code' as const }, { nome: 'apps.category.codigo' }),
  withTexts({ id: 'dados' as const }, { nome: 'apps.category.dados' }),
  withTexts({ id: 'vendas' as const }, { nome: 'apps.category.vendas' }),
  withTexts({ id: 'pagamentos' as const }, { nome: 'apps.category.pagamentos' }),
  withTexts({ id: 'design' as const }, { nome: 'apps.category.design' }),
  withTexts({ id: 'docs' as const }, { nome: 'apps.category.docs' }),
  withTexts({ id: 'local' as const }, { nome: 'apps.category.local' }),
]

export interface AppGuide {
  indice: string
  uso: string
}

export const APP_INDEX_LIMIT = 100
export const APP_USAGE_LIMIT = 500

export interface AppCatalog {
  id: string
  nome: string
  descricao: string
  categoria: AppCategory
  destaque?: boolean
  transporte: Connection['transporte']
  url: string
  args?: string[]
  autenticacao: Connection['autenticacao']
  ajudaToken?: string
  precisaCliente?: string
  ajudaOauth?: string
  modosToken?: { id: string; rotulo: string; email?: boolean; ajuda: string }[]
  guia: AppGuide
  docs: string
  cor: string
  linkToken?: string
  enderecos?: { rotulo: string; url: string }[]
}

export interface ConnectionHeader {
  nome: string
  valor: string
}

export const FORBIDDEN_HEADERS = [
  'host',
  'content-length',
  'content-type',
  'accept',
  'connection',
  'transfer-encoding',
  'upgrade',
  'te',
  'trailer',
  'keep-alive',
  'proxy-authorization',
  'mcp-session-id',
  'mcp-protocol-version',
  'last-event-id',
] as const

export function invalidHeader(c: ConnectionHeader): string | null {
  const name = c.nome.trim()
  if (!/^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,100}$/.test(name))
    return translate('apps.header.invalidName', { name: name || translate('apps.header.empty') })
  if ((FORBIDDEN_HEADERS as readonly string[]).includes(name.toLowerCase()))
    return translate('apps.header.protocol', { name: name })
  if (!c.valor) return translate('apps.header.missingValue', { name: name })
  if (c.valor.length > 4000) return translate('apps.header.tooLong', { name: name })
  if (/[\r\n\0]/.test(c.valor)) return translate('apps.header.lineBreak', { name: name })
  return null
}

export const appKey = (connectionId: Id) => `app:${connectionId}`
export * from './appsCatalog'
