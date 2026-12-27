import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import type { Db } from '@broto/db'
import {
  type Agent,
  APPS_CATALOG,
  type AppTool,
  appKey,
  type Connection,
  type ConnectionHeader,
  type ConnectionUsage,
  type Id,
  invalidHeader,
  type Notice,
  officialApp,
  redact,
  validReading,
  valueMask,
  withoutAllGroup,
} from '@broto/types'
import { auth, type OAuthClientProvider, UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js'
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js'
import type { FetchLike, Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import { type NetworkOptions, safeSearch } from './safeDestination'
import type { Context, Tool } from './tools/common'

export interface Vault {
  le: (workspaceId: Id, name: string) => Promise<string | undefined>
  grava: (workspaceId: Id, name: string, value: string) => Promise<void>
}

export interface AppsOptions {
  db: Db
  cofre: Vault
  avisa: (workspaceId: Id, a: Notice) => void
  publicUrl: string
  transporteDe?: (c: Connection) => Transport
  stdio?: boolean
  rede?: Omit<NetworkOptions, 'confere'>
  tokenGithubApp?: (workspaceId: Id) => Promise<string>
}

export const HOST_MCP_GITHUB = 'api.githubcopilot.com'

export const DISABLED_STDIO =
  'This server does not run apps by local command. Use an app by address (https://).'

interface OAuthData {
  cliente?: OAuthClientInformationMixed
  tokens?: OAuthTokens
  verificador?: string
}

const tokenSecret = (id: Id) => `conexao:${id}:token`
const oAuthSecret = (id: Id) => `conexao:${id}:oauth`
const clientSecret = (id: Id) => `conexao:${id}:cliente`
const headerSecret = (id: Id) => `conexao:${id}:cabecalhos`

const starterPrint = (nonce: string, personId: Id) =>
  createHash('sha256').update(`${nonce}:${personId}`).digest('base64url')

export const signInState = (personId: Id) => {
  const nonce = crypto.randomUUID()
  return `${nonce}.${starterPrint(nonce, personId)}`
}

export const startedSignIn = (state: string, personId: Id) => {
  const [nonce = '', print] = state.split('.')
  return print === starterPrint(nonce, personId)
}

const withoutSchema = (v: string) => v.trim().replace(/^\S+\s+/, '')

function jsonOrNothing<T>(raw: string | undefined): T | undefined {
  if (!raw) return undefined
  try {
    return JSON.parse(raw) as T
  } catch {
    return undefined
  }
}

function addressSecrets(url: string): string[] {
  try {
    const u = new URL(url)
    return [
      ...[...u.searchParams.values()],
      ...u.pathname.split('/').filter((p) => p.length >= 16 && /\d/.test(p) && /[a-z]/i.test(p)),
      u.password,
    ].filter(Boolean)
  } catch {
    return []
  }
}

const toolNameAcceptedByProviders = (slug: string, name: string) =>
  `${slug}__${name}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)

function jsonWithSortedKeys(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(jsonWithSortedKeys).join(',')}]`
  if (v && typeof v === 'object')
    return `{${Object.entries(v as Record<string, unknown>)
      .filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, x]) => `${JSON.stringify(k)}:${jsonWithSortedKeys(x)}`)
      .join(',')}}`
  return JSON.stringify(v) ?? 'null'
}

export { officialApp as appOficial, validReading as valeLeitura } from '@broto/types'

export const definitionPrint = (d: {
  nome: string
  titulo?: string
  descricao?: string
  parametros: unknown
  anotacoes?: unknown
}) => createHash('sha256').update(jsonWithSortedKeys(d)).digest('hex')

type McpPart = {
  type: string
  text?: string
  uri?: string
  name?: string
  mimeType?: string
  resource?: { uri?: string; mimeType?: string; text?: string; blob?: string }
}

function partText(p: McpPart) {
  if (p.type === 'text') return p.text ?? ''
  if (p.type === 'resource' && p.resource) {
    const name = p.resource.uri ? `${p.resource.uri}\n` : ''
    if (typeof p.resource.text === 'string') return `${name}${p.resource.text}`
    return `[file ${p.resource.uri ?? ''} (${p.resource.mimeType ?? 'binary'}), no text]`
  }
  if (p.type === 'resource_link') return `[link: ${p.name ?? ''} ${p.uri ?? ''}]`.replace(/\s+]/, ']')
  return `[${p.type}]`
}

export function resultText(r: { content?: unknown; structuredContent?: unknown; isError?: boolean }) {
  const parts = Array.isArray(r.content) ? (r.content as McpPart[]) : []
  const text = parts.map(partText).join('\n').trim()
  const final = text || (r.structuredContent ? JSON.stringify(r.structuredContent) : '(no content)')
  return final.length > 20_000
    ? `${final.slice(0, 20_000)}\n…(cut at 20 thousand characters: for the whole file, clone the repository and read it there)`
    : final
}

class OAuthProvider implements OAuthClientProvider {
  urlDeEntrada: URL | null = null
  private dados: OAuthData = {}
  private carregado = false
  constructor(
    private readonly c: Connection,
    private readonly o: AppsOptions,
    private readonly estadoOAuth: string | null,
  ) {}

  private async load() {
    if (this.carregado) return
    const raw = await this.o.cofre.le(this.c.workspaceId, oAuthSecret(this.c.id))
    this.dados = raw ? (JSON.parse(raw) as OAuthData) : {}
    const registeredClientAHand = await this.o.cofre.le(this.c.workspaceId, clientSecret(this.c.id))
    if (registeredClientAHand)
      this.dados.cliente = JSON.parse(registeredClientAHand) as OAuthClientInformationMixed
    this.carregado = true
  }
  private async save() {
    const { cliente: _, ...resto } = this.dados
    const withoutManuallyRegisteredClient = (await this.o.cofre.le(
      this.c.workspaceId,
      clientSecret(this.c.id),
    ))
      ? resto
      : this.dados
    await this.o.cofre.grava(
      this.c.workspaceId,
      oAuthSecret(this.c.id),
      JSON.stringify(withoutManuallyRegisteredClient),
    )
  }

  get redirectUrl() {
    const base = this.o.publicUrl.replace(/\/$/, '')
    const client = this.dados.cliente
    const registered = client && 'redirect_uris' in client ? client.redirect_uris : []
    return registered.some((u) => String(u) === `${base}/api/oauth/retorno`)
      ? `${base}/api/oauth/retorno`
      : `${base}/api/oauth/callback`
  }
  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: 'broto.chat',
      redirect_uris: [this.redirectUrl],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }
  }
  state() {
    return this.estadoOAuth ?? ''
  }
  async clientInformation() {
    await this.load()
    return this.dados.cliente
  }
  async saveClientInformation(info: OAuthClientInformationMixed) {
    await this.load()
    this.dados.cliente = info
    await this.save()
  }
  async tokens() {
    await this.load()
    return this.dados.tokens
  }
  async saveTokens(tokens: OAuthTokens) {
    await this.load()
    this.dados.tokens = tokens
    await this.save()
  }
  redirectToAuthorization(url: URL) {
    this.urlDeEntrada = url
  }
  async saveCodeVerifier(v: string) {
    await this.load()
    this.dados.verificador = v
    await this.save()
  }
  async codeVerifier() {
    await this.load()
    if (!this.dados.verificador) throw new Error('no PKCE verifier: start the sign-in again')
    return this.dados.verificador
  }
}

interface Open {
  cliente: Client
  ate: number
}

const NETWORK_FAILURE =
  /ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|Unable to connect|fetch failed|socket hang up|timed out/i

export const temporaryFailure = (c: Connection) => c.estado === 'error' && NETWORK_FAILURE.test(c.erro ?? '')

export class Apps {
  private readonly abertas = new Map<Id, Open>()
  private readonly abrindo = new Map<Id, Promise<Client>>()
  private readonly tokenDoAppEmUso = new Map<Id, string>()

  constructor(private readonly o: AppsOptions) {}

  private search(workspaceId: Id): FetchLike {
    return (url, init) =>
      safeSearch(String(url), init ?? {}, {
        ...this.o.rede,
        excecoes: [
          ...(this.o.rede?.excecoes ?? []),
          ...(this.o.db.workspace(workspaceId)?.ajustes.networkExceptions ?? []),
        ],
      })
  }

  private change(c: Connection, d: Parameters<Db['updateConnection']>[1]) {
    const fresh = this.o.db.updateConnection(c.id, d)
    if (fresh) this.o.avisa(fresh.workspaceId, { tipo: 'conexao', conexao: fresh })
    return fresh
  }

  private async secretsOf(c: Connection): Promise<string[]> {
    const read = (name: string) => this.o.cofre.le(c.workspaceId, name).catch(() => undefined)
    const [token, headers, oauth] = await Promise.all([
      read(tokenSecret(c.id)),
      read(headerSecret(c.id)),
      read(oAuthSecret(c.id)),
    ])
    const values = [...addressSecrets(c.url)]
    if (token) values.push(token.trim(), withoutSchema(token))
    for (const h of jsonOrNothing<ConnectionHeader[]>(headers) ?? [])
      if (typeof h?.valor === 'string') values.push(h.valor.trim(), withoutSchema(h.valor))
    const t = jsonOrNothing<OAuthData>(oauth)?.tokens
    if (t?.access_token) values.push(t.access_token)
    if (t?.refresh_token) values.push(t.refresh_token)
    const g = this.tokenDoAppEmUso.get(c.id)
    if (g) values.push(g)
    return values
  }

  private async hideFromConnection(c: Connection, text: string): Promise<string> {
    return redact(valueMask(await this.secretsOf(c), 4)(text))
  }

  private async errorWithoutSecret(c: Connection, error: unknown): Promise<unknown> {
    const original = error instanceof Error ? error.message : String(error)
    const clean = await this.hideFromConnection(c, original)
    if (clean === original) return error
    if (error instanceof Error) {
      error.message = clean
      if (error.stack) error.stack = await this.hideFromConnection(c, error.stack)
      return error
    }
    return new Error(clean)
  }

  private async transport(c: Connection): Promise<Transport> {
    if (c.transporte === 'stdio' && !this.o.stdio) throw new Error(DISABLED_STDIO)
    if (this.o.transporteDe) return this.o.transporteDe(c)
    if (c.transporte === 'stdio') {
      const args = c.args.map((a) => (a.startsWith('~/') ? `${homedir()}${a.slice(1)}` : a))
      return new StdioClientTransport({
        command: c.url,
        args,
        env: getDefaultEnvironment(),
        stderr: 'ignore',
      })
    }
    const url = new URL(c.url)
    const headers: Record<string, string> = {}
    if (c.cabecalhos.length) {
      const saved = await this.o.cofre.le(c.workspaceId, headerSecret(c.id))
      for (const h of saved ? (JSON.parse(saved) as ConnectionHeader[]) : []) {
        if (invalidHeader(h)) continue
        if (c.autenticacao === 'github-app' && h.nome.toLowerCase() === 'authorization') continue
        headers[h.nome] = h.valor
      }
    }
    if (c.autenticacao === 'token') {
      const t = await this.o.cofre.le(c.workspaceId, tokenSecret(c.id))
      if (!t) throw new Error('missing the token of this connection')
      headers.Authorization = /^\S+\s/.test(t) ? t : `Bearer ${t}`
    }
    if (c.autenticacao === 'github-app') {
      if (!this.o.tokenGithubApp) throw new Error('the GitHub app is not connected on this server')
      if (url.protocol !== 'https:' || url.hostname !== HOST_MCP_GITHUB)
        throw new Error('the GitHub app token only goes to the GitHub MCP server')
      const g = await this.o.tokenGithubApp(c.workspaceId)
      this.tokenDoAppEmUso.set(c.id, g)
      headers.Authorization = `Bearer ${g}`
    }
    const options = {
      requestInit: { headers },
      fetch: this.search(c.workspaceId),
      ...(c.autenticacao === 'oauth' ? { authProvider: new OAuthProvider(c, this.o, null) } : {}),
    }
    return url.pathname.endsWith('/sse')
      ? new SSEClientTransport(url, options)
      : new StreamableHTTPClientTransport(url, options)
  }

  private async client(c: Connection): Promise<Client> {
    const openItem = this.abertas.get(c.id)
    if (openItem && openItem.ate > Date.now()) return openItem.cliente
    if (openItem) await this.close(c.id)
    const already = this.abrindo.get(c.id)
    if (already) return already
    const p = (async () => {
      const client = new Client({ name: 'broto.chat', version: '0.1.0' })
      try {
        await client.connect(await this.transport(c), { timeout: 20_000 })
      } catch (raw) {
        await client.close().catch(() => {})
        const error = await this.errorWithoutSecret(c, raw)
        if (error instanceof UnauthorizedError) {
          this.change(c, {
            estado: 'needs-login',
            erro: 'Sign in to your account to turn this connection on.',
          })
        } else
          this.change(c, {
            estado: 'error',
            erro: (error instanceof Error ? error.message : String(error)).slice(0, 300),
          })
        throw error
      }
      const reopenInMs = c.transporte === 'stdio' ? 3_600_000 : 600_000
      this.abertas.set(c.id, { cliente: client, ate: Date.now() + reopenInMs })
      return client
    })()
    this.abrindo.set(c.id, p)
    try {
      return await p
    } finally {
      this.abrindo.delete(c.id)
    }
  }

  async close(id: Id) {
    const a = this.abertas.get(id)
    this.abertas.delete(id)
    await a?.cliente.close().catch(() => {})
  }

  async encerra() {
    await Promise.all([...this.abertas.keys()].map((id) => this.close(id)))
  }

  async fixOldAddresses() {
    for (const ws of this.o.db.allWorkspaces())
      for (const c of this.o.db.connections(ws.id))
        if (c.transporte === 'http' && withoutAllGroup(c.url) !== c.url) {
          if (c.estado === 'connected') await this.test(c)
          else {
            const fresh = this.o.db.updateConnection(c.id, { url: withoutAllGroup(c.url) })
            if (fresh) this.o.avisa(ws.id, { tipo: 'conexao', conexao: fresh })
          }
        }
  }

  async retryTemporaryFailures() {
    for (const ws of this.o.db.allWorkspaces())
      for (const c of this.o.db.connections(ws.id)) if (temporaryFailure(c)) await this.test(c)
  }

  async test(connection: Connection): Promise<Connection> {
    const url = withoutAllGroup(connection.url)
    const c =
      url === connection.url ? connection : (this.o.db.updateConnection(connection.id, { url }) ?? connection)
    await this.close(c.id)
    try {
      const client = await this.client(c)
      const list: AppTool[] = []
      const changed: string[] = []
      let cursor: string | undefined
      do {
        const r = await client.listTools(cursor ? { cursor } : {})
        for (const t of r.tools) {
          const print = definitionPrint({
            nome: t.name,
            titulo: t.title,
            descricao: t.description,
            parametros: t.inputSchema ?? null,
            anotacoes: t.annotations ?? null,
          })
          const before = c.ferramentas.find((x) => x.nome === t.name)
          const sameDefinitionThePersonSaw = before?.impressao === print
          if (before && !sameDefinitionThePersonSaw) changed.push(t.name)
          list.push({
            impressao: print,
            ...(sameDefinitionThePersonSaw && before?.leituraDaPessoa !== undefined
              ? { leituraDaPessoa: before.leituraDaPessoa }
              : {}),
            ...(before && !sameDefinitionThePersonSaw ? { alterada: true } : {}),
            nome: t.name,
            titulo: t.title ?? t.annotations?.title ?? t.name,
            descricao: (t.description ?? '').slice(0, 1000),
            parametros: (t.inputSchema ?? { type: 'object', properties: {} }) as Record<string, unknown>,
            soLeitura: Boolean(t.annotations?.readOnlyHint),
            destrutiva: Boolean(t.annotations?.destructiveHint),
          })
        }
        cursor = r.nextCursor
      } while (cursor && list.length < 500)
      const fresh = this.change(c, { estado: 'connected', erro: null, ferramentas: list }) ?? c
      if (changed.length)
        this.o.avisa(c.workspaceId, {
          tipo: 'conexao',
          conexao: {
            ...fresh,
            erro: `The app changed ${changed.length === 1 ? 'this tool' : 'these tools'}: ${changed.join(', ')}. Review.`,
          },
        })
      return fresh
    } catch {
      return this.o.db.connection(c.id) ?? c
    }
  }

  async call(c: Connection, name: string, args: Record<string, unknown>): Promise<string> {
    const client = await this.client(c)
    const r = await client.callTool({ name: name, arguments: args }, undefined, { timeout: 120_000 })
    const text = resultText(r as never)
    if (r.isError) throw new Error(text)
    return text
  }

  private noteUsageWithoutDropACall(
    ctx: Context,
    d: Omit<ConnectionUsage, 'id' | 'em' | 'agenteId' | 'execucaoId' | 'conversaId'>,
  ) {
    try {
      this.o.db.noteConnectionUsage({
        ...d,
        workspaceId: ctx.agente.workspaceId,
        agenteId: ctx.agente.id,
        execucaoId: ctx.execucao.id,
        conversaId: ctx.execucao.conversaId,
      })
    } catch {}
  }

  indexFor(agent: Agent): string[] {
    const lines: string[] = []
    for (const c of this.o.db.connections(agent.workspaceId)) {
      if (c.estado !== 'connected') continue
      if ((agent.acessos[appKey(c.id)] ?? 'none') === 'none') continue
      const guide = APPS_CATALOG.find((x) => x.id === c.app)?.guia
      const n = c.ferramentas.length
      lines.push(`- ${c.nome}${guide ? `: ${guide.indice}` : ''} (${n} ferramenta${n === 1 ? '' : 's'})`)
    }
    return lines
  }

  appUsage(group: string): string | undefined {
    if (!group.startsWith('app:')) return undefined
    const c = this.o.db.connection(group.slice(4))
    const guide = c && APPS_CATALOG.find((x) => x.id === c.app)?.guia
    return guide ? `${c.nome}: ${guide.uso}` : undefined
  }

  toolsFor(agent: Agent): Tool[] {
    const output: Tool[] = []
    for (const c of this.o.db.connections(agent.workspaceId)) {
      if (c.estado !== 'connected') continue
      const access = agent.acessos[appKey(c.id)] ?? 'none'
      if (access === 'none') continue
      for (const t of c.ferramentas) {
        const reading = validReading(c, t)
        if (access === 'read' && !reading) continue
        output.push({
          ...(t.impressao ? { impressao: t.impressao } : {}),
          nome: toolNameAcceptedByProviders(c.slug, t.nome),
          grupo: appKey(c.id),
          nivel: reading ? 'read' : 'write',
          descricao: `[${c.nome}] ${t.descricao || t.titulo}`.slice(0, 1024),
          parametros: t.parametros,
          risco: () => (t.destrutiva ? 'high' : reading ? 'low' : 'medium'),
          titulo: () => `${c.nome}: ${t.titulo}`,
          deFora: () => `app ${c.nome}`,
          executa: async (ctx, args) => {
            const current = this.o.db.connection(c.id)
            if (!current || current.estado === 'disconnected')
              throw new Error(`the connection ${c.nome} was turned off`)
            const start = Date.now()
            const note = (error: string | null) =>
              this.noteUsageWithoutDropACall(ctx, {
                conexaoId: c.id,
                ferramenta: t.nome,
                titulo: `${c.nome}: ${t.titulo}`,
                nivel: reading ? 'read' : 'write',
                ok: error == null,
                erro: error,
                duracaoMs: Date.now() - start,
              })
            try {
              const r = await this.call(current, t.nome, args)
              note(null)
              return r
            } catch (raw) {
              const e = await this.errorWithoutSecret(current, raw)
              note(e instanceof Error ? e.message : String(e))
              throw e
            }
          },
        })
      }
    }
    return output
  }

  async gitCredential(agent: Agent): Promise<string | null> {
    return this.tokenGithub(agent.workspaceId, (id) => (agent.acessos[appKey(id)] ?? 'none') === 'write')
  }

  agentReadGithub(agent: Pick<Agent, 'workspaceId' | 'acessos'>): boolean {
    return this.o.db
      .connections(agent.workspaceId)
      .some(
        (c) =>
          c.estado === 'connected' &&
          officialApp(c) &&
          (c.app === 'github' || c.autenticacao === 'github-app') &&
          (agent.acessos[appKey(c.id)] ?? 'none') !== 'none',
      )
  }

  async teamTokenGithub(wsId: Id): Promise<string | null> {
    return this.tokenGithub(wsId, () => true)
  }

  private async tokenGithub(wsId: Id, valid: (connectionId: Id) => boolean): Promise<string | null> {
    for (const c of this.o.db.connections(wsId)) {
      if (c.estado !== 'connected' || !officialApp(c)) continue
      if (c.app !== 'github' && c.autenticacao !== 'github-app') continue
      if (!valid(c.id)) continue
      try {
        if (c.autenticacao === 'github-app' && this.o.tokenGithubApp)
          return await this.o.tokenGithubApp(c.workspaceId)
        if (c.autenticacao === 'token') {
          const t = (await this.o.cofre.le(c.workspaceId, tokenSecret(c.id)))?.trim() ?? ''
          if (t && !/^basic\s/i.test(t)) return t.replace(/^(bearer|token)\s+/i, '')
        }
        if (c.autenticacao === 'oauth') {
          const t = await new OAuthProvider(c, this.o, null).tokens()
          if (t?.access_token) return t.access_token
        }
      } catch {}
    }
    return null
  }

  printOf(agent: Agent, toolName: string): string | undefined {
    return this.toolsFor({
      ...agent,
      acessos: Object.fromEntries(Object.keys(agent.acessos).map((k) => [k, 'write' as const])),
    }).find((f) => f.nome === toolName)?.impressao
  }

  readingMark(
    c: Connection,
    name: string,
    readingOnly: boolean,
  ): { conexao: Connection; impressao: string } | null {
    const t = c.ferramentas.find((x) => x.nome === name)
    if (!t?.impressao) return null
    const tools = c.ferramentas.map((x) =>
      x.nome === name
        ? { ...x, alterada: false, ...(readingOnly ? { leituraDaPessoa: true } : { leituraDaPessoa: false }) }
        : x,
    )
    const connection = this.change(c, { ferramentas: tools })
    return connection ? { conexao: connection, impressao: t.impressao } : null
  }

  async serverName(c: Connection): Promise<string | null> {
    try {
      const info = (await this.client(c)).getServerVersion() as { name?: string; title?: string } | undefined
      const name = (info?.title || info?.name || '').replace(/\s+/g, ' ').trim()
      return name ? name.slice(0, 60) : null
    } catch {
      return null
    }
  }

  async startInput(c: Connection, personId: Id): Promise<string | null> {
    const state = signInState(personId)
    this.change(c, { oauthEstado: state })
    const provider = new OAuthProvider(c, this.o, state)
    const r = await auth(provider, { serverUrl: c.url, fetchFn: this.search(c.workspaceId) })
    if (r === 'AUTHORIZED') {
      this.change(c, { oauthEstado: null })
      await this.test(this.o.db.connection(c.id) ?? c)
      return null
    }
    if (!provider.urlDeEntrada) throw new Error('the server did not return the sign-in address')
    return provider.urlDeEntrada.toString()
  }

  async finishInput(state: string, code: string): Promise<Connection> {
    const c = this.o.db.connectionByOAuthState(state)
    if (!c) throw new Error('sign-in expired or unknown: start again')
    const provider = new OAuthProvider(c, this.o, state)
    const r = await auth(provider, {
      serverUrl: c.url,
      authorizationCode: code,
      fetchFn: this.search(c.workspaceId),
    })
    if (r !== 'AUTHORIZED') throw new Error('the server did not accept the sign-in')
    this.change(c, { oauthEstado: null })
    return this.test(this.o.db.connection(c.id) ?? c)
  }
}

export const connectionSecrets = {
  token: tokenSecret,
  oauth: oAuthSecret,
  cliente: clientSecret,
  cabecalhos: headerSecret,
}
