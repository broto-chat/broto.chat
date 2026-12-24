import { createHmac, createSign, timingSafeEqual } from 'node:crypto'
import { localAddress } from '@broto/config'
import type { Id } from '@broto/types'
import { random } from './sso'

export const COAUTOR_GITHUB = 'Co-authored-by: Claude Sonnet 5.5 <noreply@anthropic.com>'

export function commitMessage(message: string): string {
  const clear = message
    .split('\n')
    .filter((l) => !/^\s*co-authored-by:/i.test(l))
    .join('\n')
    .trimEnd()
  return `${clear}\n\n${COAUTOR_GITHUB}\n`
}

export const GITHUB_PERMISSIONS = {
  metadata: 'read',
  contents: 'write',
  pull_requests: 'write',
  issues: 'write',
} as const

export const GITHUB_EVENTS: readonly string[] = [
  'issues',
  'issue_comment',
  'pull_request',
  'pull_request_review',
  'push',
]

const EVENT_PERMISSION: Record<string, string> = {
  pull_request: 'pull_requests',
  pull_request_review: 'pull_requests',
  issues: 'issues',
  issue_comment: 'issues',
  push: 'contents',
}

export function manifestProblems(manifest: {
  default_permissions: Record<string, string>
  default_events: readonly string[]
}): string[] {
  const problems: string[] = []
  for (const e of manifest.default_events) {
    if (e.startsWith('installation')) problems.push(`event ${e} is not in the manifest`)
    else if (!manifest.default_permissions[EVENT_PERMISSION[e] ?? e]) {
      problems.push(`event ${e} without the matching permission`)
    }
  }
  return problems
}

export const APP_GITHUB_SECRET = 'github-app:credenciais'
export const INSTALLATION_GITHUB_SECRET = 'github-app:instalacao'

export const API = 'https://api.github.com'
export const HEADERS_API = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' }

export type Credentials = {
  appId: number
  slug: string
  clientId: string
  clientSecret: string
  pem: string
  webhookSecret: string
}
export type Installation = { id: number; conta: string }

export type AppGithubState = {
  estado: 'nao_criado' | 'criado' | 'instalado' | 'erro'
  podeConectar: boolean
  motivo: string | null
  app: { id: number; slug: string } | null
  instalacao: { id: number; conta: string } | null
  erro: string | null
}

export function publicUrlValidate(open: string): boolean {
  return open.startsWith('https://') && !localAddress(open)
}

type PendingEntry = { pessoaId: Id; workspaceId: Id; tipo: 'manifest' | 'instalar'; ate: number }

export class States {
  private readonly m = new Map<string, PendingEntry>()
  save(p: Omit<PendingEntry, 'ate'>) {
    const state = random(24)
    this.m.set(state, { ...p, ate: Date.now() + 10 * 60_000 })
    if (this.m.size > 500) for (const [k, v] of this.m) if (v.ate < Date.now()) this.m.delete(k)
    return state
  }
  get(state: string) {
    const p = this.m.get(state)
    this.m.delete(state)
    return p && p.ate > Date.now() ? p : null
  }
}

const b64u = (x: Buffer | string) => Buffer.from(x).toString('base64url')

export function appJwt(appId: number, pem: string, now = Date.now()): string {
  const iat = Math.floor(now / 1000) - 30
  const body = `${b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64u(JSON.stringify({ iat, exp: iat + 9 * 60, iss: String(appId) }))}`
  const s = createSign('RSA-SHA256')
  s.update(body)
  return `${body}.${s.sign(pem).toString('base64url')}`
}

export function signatureValidate(secret: string, rawBody: string, header: string | undefined): boolean {
  if (!header?.startsWith('sha256=')) return false
  const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`)
  const data = Buffer.from(header)
  return data.length === expected.length && timingSafeEqual(data, expected)
}

export type GithubApp = {
  token: (ws: Id) => Promise<string>
  estado: (ws: Id) => Promise<AppGithubState>
}
