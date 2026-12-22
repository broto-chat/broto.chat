import { createHmac, createSign, timingSafeEqual } from 'node:crypto'
import { enderecoLocal } from '@broto/config'
import type { Id } from '@broto/tipos'
import { aleatorio } from './sso'

export const COAUTOR_GITHUB = 'Co-authored-by: Claude Sonnet 5.5 <noreply@anthropic.com>'

export function mensagemDeCommit(mensagem: string): string {
  const limpa = mensagem
    .split('\n')
    .filter((l) => !/^\s*co-authored-by:/i.test(l))
    .join('\n')
    .trimEnd()
  return `${limpa}\n\n${COAUTOR_GITHUB}\n`
}

export const PERMISSOES_GITHUB = {
  metadata: 'read',
  contents: 'write',
  pull_requests: 'write',
  issues: 'write',
} as const

export const EVENTOS_GITHUB: readonly string[] = [
  'issues',
  'issue_comment',
  'pull_request',
  'pull_request_review',
  'push',
]

const PERMISSAO_DO_EVENTO: Record<string, string> = {
  pull_request: 'pull_requests',
  pull_request_review: 'pull_requests',
  issues: 'issues',
  issue_comment: 'issues',
  push: 'contents',
}

export function problemasDoManifest(manifest: {
  default_permissions: Record<string, string>
  default_events: readonly string[]
}): string[] {
  const problemas: string[] = []
  for (const e of manifest.default_events) {
    if (e.startsWith('installation')) problemas.push(`event ${e} is not in the manifest`)
    else if (!manifest.default_permissions[PERMISSAO_DO_EVENTO[e] ?? e]) {
      problemas.push(`event ${e} without the matching permission`)
    }
  }
  return problemas
}

export const SEGREDO_GITHUB_APP = 'github-app:credenciais'
export const SEGREDO_GITHUB_INSTALACAO = 'github-app:instalacao'

export const API = 'https://api.github.com'
export const HEADERS_API = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' }

export type Credenciais = {
  appId: number
  slug: string
  clientId: string
  clientSecret: string
  pem: string
  webhookSecret: string
}
export type Instalacao = { id: number; conta: string }

export type EstadoGithubApp = {
  estado: 'nao_criado' | 'criado' | 'instalado' | 'erro'
  podeConectar: boolean
  motivo: string | null
  app: { id: number; slug: string } | null
  instalacao: { id: number; conta: string } | null
  erro: string | null
}

export function urlPublicaValida(publico: string): boolean {
  return publico.startsWith('https://') && !enderecoLocal(publico)
}

type Pendente = { pessoaId: Id; workspaceId: Id; tipo: 'manifest' | 'instalar'; ate: number }

export class Estados {
  private readonly m = new Map<string, Pendente>()
  guarda(p: Omit<Pendente, 'ate'>) {
    const state = aleatorio(24)
    this.m.set(state, { ...p, ate: Date.now() + 10 * 60_000 })
    if (this.m.size > 500) for (const [k, v] of this.m) if (v.ate < Date.now()) this.m.delete(k)
    return state
  }
  pega(state: string) {
    const p = this.m.get(state)
    this.m.delete(state)
    return p && p.ate > Date.now() ? p : null
  }
}

const b64u = (x: Buffer | string) => Buffer.from(x).toString('base64url')

export function jwtDoApp(appId: number, pem: string, agora = Date.now()): string {
  const iat = Math.floor(agora / 1000) - 30
  const corpo = `${b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64u(JSON.stringify({ iat, exp: iat + 9 * 60, iss: String(appId) }))}`
  const s = createSign('RSA-SHA256')
  s.update(corpo)
  return `${corpo}.${s.sign(pem).toString('base64url')}`
}

export function assinaturaValida(
  segredo: string,
  corpoBruto: string,
  cabecalho: string | undefined,
): boolean {
  if (!cabecalho?.startsWith('sha256=')) return false
  const esperado = Buffer.from(`sha256=${createHmac('sha256', segredo).update(corpoBruto).digest('hex')}`)
  const dado = Buffer.from(cabecalho)
  return dado.length === esperado.length && timingSafeEqual(dado, esperado)
}

export type GithubApp = {
  token: (ws: Id) => Promise<string>
  estado: (ws: Id) => Promise<EstadoGithubApp>
}
