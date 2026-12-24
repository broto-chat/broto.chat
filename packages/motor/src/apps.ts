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
} from '@broto/tipos'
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
import { buscaSegura, type OpcoesRede } from './destinoSeguro'
import type { Contexto, Ferramenta } from './ferramentas/comum'

export interface Cofre {
  le: (workspaceId: Id, nome: string) => Promise<string | undefined>
  grava: (workspaceId: Id, nome: string, valor: string) => Promise<void>
}

export interface OpcoesApps {
  db: Db
  cofre: Cofre
  avisa: (workspaceId: Id, a: Notice) => void
  publicUrl: string
  transporteDe?: (c: Connection) => Transport
  stdio?: boolean
  rede?: Omit<OpcoesRede, 'confere'>
  tokenGithubApp?: (workspaceId: Id) => Promise<string>
}

export const HOST_MCP_GITHUB = 'api.githubcopilot.com'

export const STDIO_DESLIGADO =
  'This server does not run apps by local command. Use an app by address (https://).'

interface DadosOAuth {
  cliente?: OAuthClientInformationMixed
  tokens?: OAuthTokens
  verificador?: string
}

const segredoToken = (id: Id) => `conexao:${id}:token`
const segredoOAuth = (id: Id) => `conexao:${id}:oauth`
const segredoCliente = (id: Id) => `conexao:${id}:cliente`
const segredoCabecalhos = (id: Id) => `conexao:${id}:cabecalhos`

const semEsquema = (v: string) => v.trim().replace(/^\S+\s+/, '')

function jsonOuNada<T>(bruto: string | undefined): T | undefined {
  if (!bruto) return undefined
  try {
    return JSON.parse(bruto) as T
  } catch {
    return undefined
  }
}

function segredosDoEndereco(url: string): string[] {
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

const nomeFerramentaAceitaPelosProvedores = (slug: string, nome: string) =>
  `${slug}__${nome}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)

function jsonComChavesOrdenadas(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(jsonComChavesOrdenadas).join(',')}]`
  if (v && typeof v === 'object')
    return `{${Object.entries(v as Record<string, unknown>)
      .filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, x]) => `${JSON.stringify(k)}:${jsonComChavesOrdenadas(x)}`)
      .join(',')}}`
  return JSON.stringify(v) ?? 'null'
}

export { officialApp as appOficial, validReading as valeLeitura } from '@broto/tipos'

export const impressaoDaDefinicao = (d: {
  nome: string
  titulo?: string
  descricao?: string
  parametros: unknown
  anotacoes?: unknown
}) => createHash('sha256').update(jsonComChavesOrdenadas(d)).digest('hex')

type ParteMcp = {
  type: string
  text?: string
  uri?: string
  name?: string
  mimeType?: string
  resource?: { uri?: string; mimeType?: string; text?: string; blob?: string }
}

function textoDaParte(p: ParteMcp) {
  if (p.type === 'text') return p.text ?? ''
  if (p.type === 'resource' && p.resource) {
    const nome = p.resource.uri ? `${p.resource.uri}\n` : ''
    if (typeof p.resource.text === 'string') return `${nome}${p.resource.text}`
    return `[file ${p.resource.uri ?? ''} (${p.resource.mimeType ?? 'binary'}), no text]`
  }
  if (p.type === 'resource_link') return `[link: ${p.name ?? ''} ${p.uri ?? ''}]`.replace(/\s+]/, ']')
  return `[${p.type}]`
}

export function textoDoResultado(r: { content?: unknown; structuredContent?: unknown; isError?: boolean }) {
  const partes = Array.isArray(r.content) ? (r.content as ParteMcp[]) : []
  const texto = partes.map(textoDaParte).join('\n').trim()
  const final = texto || (r.structuredContent ? JSON.stringify(r.structuredContent) : '(no content)')
  return final.length > 20_000
    ? `${final.slice(0, 20_000)}\n…(cut at 20 thousand characters: for the whole file, clone the repository and read it there)`
    : final
}

class ProvedorOAuth implements OAuthClientProvider {
  urlDeEntrada: URL | null = null
  private dados: DadosOAuth = {}
  private carregado = false
  constructor(
    private readonly c: Connection,
    private readonly o: OpcoesApps,
    private readonly estadoOAuth: string | null,
  ) {}

  private async carrega() {
    if (this.carregado) return
    const bruto = await this.o.cofre.le(this.c.workspaceId, segredoOAuth(this.c.id))
    this.dados = bruto ? (JSON.parse(bruto) as DadosOAuth) : {}
    const clienteCadastradoAMao = await this.o.cofre.le(this.c.workspaceId, segredoCliente(this.c.id))
    if (clienteCadastradoAMao)
      this.dados.cliente = JSON.parse(clienteCadastradoAMao) as OAuthClientInformationMixed
    this.carregado = true
  }
  private async salva() {
    const { cliente: _, ...resto } = this.dados
    const semClienteCadastradoAMao = (await this.o.cofre.le(this.c.workspaceId, segredoCliente(this.c.id)))
      ? resto
      : this.dados
    await this.o.cofre.grava(
      this.c.workspaceId,
      segredoOAuth(this.c.id),
      JSON.stringify(semClienteCadastradoAMao),
    )
  }

  get redirectUrl() {
    return `${this.o.publicUrl.replace(/\/$/, '')}/api/oauth/retorno`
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
    await this.carrega()
    return this.dados.cliente
  }
  async saveClientInformation(info: OAuthClientInformationMixed) {
    await this.carrega()
    this.dados.cliente = info
    await this.salva()
  }
  async tokens() {
    await this.carrega()
    return this.dados.tokens
  }
  async saveTokens(tokens: OAuthTokens) {
    await this.carrega()
    this.dados.tokens = tokens
    await this.salva()
  }
  redirectToAuthorization(url: URL) {
    this.urlDeEntrada = url
  }
  async saveCodeVerifier(v: string) {
    await this.carrega()
    this.dados.verificador = v
    await this.salva()
  }
  async codeVerifier() {
    await this.carrega()
    if (!this.dados.verificador) throw new Error('no PKCE verifier: start the sign-in again')
    return this.dados.verificador
  }
}

interface Aberta {
  cliente: Client
  ate: number
}

export class Apps {
  private readonly abertas = new Map<Id, Aberta>()
  private readonly abrindo = new Map<Id, Promise<Client>>()
  private readonly tokenDoAppEmUso = new Map<Id, string>()

  constructor(private readonly o: OpcoesApps) {}

  private readonly busca: FetchLike = (url, init) => buscaSegura(String(url), init ?? {}, this.o.rede)

  private muda(c: Connection, d: Parameters<Db['updateConnection']>[1]) {
    const nova = this.o.db.updateConnection(c.id, d)
    if (nova) this.o.avisa(nova.workspaceId, { tipo: 'conexao', conexao: nova })
    return nova
  }

  private async segredosDe(c: Connection): Promise<string[]> {
    const le = (nome: string) => this.o.cofre.le(c.workspaceId, nome).catch(() => undefined)
    const [token, cabecalhos, oauth] = await Promise.all([
      le(segredoToken(c.id)),
      le(segredoCabecalhos(c.id)),
      le(segredoOAuth(c.id)),
    ])
    const valores = [...segredosDoEndereco(c.url)]
    if (token) valores.push(token.trim(), semEsquema(token))
    for (const h of jsonOuNada<ConnectionHeader[]>(cabecalhos) ?? [])
      if (typeof h?.valor === 'string') valores.push(h.valor.trim(), semEsquema(h.valor))
    const t = jsonOuNada<DadosOAuth>(oauth)?.tokens
    if (t?.access_token) valores.push(t.access_token)
    if (t?.refresh_token) valores.push(t.refresh_token)
    const g = this.tokenDoAppEmUso.get(c.id)
    if (g) valores.push(g)
    return valores
  }

  private async escondeDaConexao(c: Connection, texto: string): Promise<string> {
    return redact(valueMask(await this.segredosDe(c), 4)(texto))
  }

  private async erroSemSegredo(c: Connection, erro: unknown): Promise<unknown> {
    const original = erro instanceof Error ? erro.message : String(erro)
    const limpo = await this.escondeDaConexao(c, original)
    if (limpo === original) return erro
    if (erro instanceof Error) {
      erro.message = limpo
      if (erro.stack) erro.stack = await this.escondeDaConexao(c, erro.stack)
      return erro
    }
    return new Error(limpo)
  }

  private async transporte(c: Connection): Promise<Transport> {
    if (c.transporte === 'stdio' && !this.o.stdio) throw new Error(STDIO_DESLIGADO)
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
      const guardados = await this.o.cofre.le(c.workspaceId, segredoCabecalhos(c.id))
      for (const h of guardados ? (JSON.parse(guardados) as ConnectionHeader[]) : []) {
        if (invalidHeader(h)) continue
        if (c.autenticacao === 'github-app' && h.nome.toLowerCase() === 'authorization') continue
        headers[h.nome] = h.valor
      }
    }
    if (c.autenticacao === 'token') {
      const t = await this.o.cofre.le(c.workspaceId, segredoToken(c.id))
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
    const opcoes = {
      requestInit: { headers },
      fetch: this.busca,
      ...(c.autenticacao === 'oauth' ? { authProvider: new ProvedorOAuth(c, this.o, null) } : {}),
    }
    return url.pathname.endsWith('/sse')
      ? new SSEClientTransport(url, opcoes)
      : new StreamableHTTPClientTransport(url, opcoes)
  }

  private async cliente(c: Connection): Promise<Client> {
    const aberta = this.abertas.get(c.id)
    if (aberta && aberta.ate > Date.now()) return aberta.cliente
    if (aberta) await this.fecha(c.id)
    const ja = this.abrindo.get(c.id)
    if (ja) return ja
    const p = (async () => {
      const cliente = new Client({ name: 'broto.chat', version: '0.1.0' })
      try {
        await cliente.connect(await this.transporte(c), { timeout: 20_000 })
      } catch (bruto) {
        await cliente.close().catch(() => {})
        const erro = await this.erroSemSegredo(c, bruto)
        if (erro instanceof UnauthorizedError) {
          this.muda(c, {
            estado: 'needs-login',
            erro: 'Sign in to your account to turn this connection on.',
          })
        } else
          this.muda(c, {
            estado: 'error',
            erro: (erro instanceof Error ? erro.message : String(erro)).slice(0, 300),
          })
        throw erro
      }
      const reabreEmMs = c.transporte === 'stdio' ? 3_600_000 : 600_000
      this.abertas.set(c.id, { cliente, ate: Date.now() + reabreEmMs })
      return cliente
    })()
    this.abrindo.set(c.id, p)
    try {
      return await p
    } finally {
      this.abrindo.delete(c.id)
    }
  }

  async fecha(id: Id) {
    const a = this.abertas.get(id)
    this.abertas.delete(id)
    await a?.cliente.close().catch(() => {})
  }

  async encerra() {
    await Promise.all([...this.abertas.keys()].map((id) => this.fecha(id)))
  }

  async corrigeEnderecosAntigos() {
    for (const ws of this.o.db.allWorkspaces())
      for (const c of this.o.db.connections(ws.id))
        if (c.transporte === 'http' && withoutAllGroup(c.url) !== c.url) {
          if (c.estado === 'connected') await this.testa(c)
          else {
            const nova = this.o.db.updateConnection(c.id, { url: withoutAllGroup(c.url) })
            if (nova) this.o.avisa(ws.id, { tipo: 'conexao', conexao: nova })
          }
        }
  }

  async testa(conexao: Connection): Promise<Connection> {
    const url = withoutAllGroup(conexao.url)
    const c = url === conexao.url ? conexao : (this.o.db.updateConnection(conexao.id, { url }) ?? conexao)
    await this.fecha(c.id)
    try {
      const cliente = await this.cliente(c)
      const lista: AppTool[] = []
      const mudou: string[] = []
      let cursor: string | undefined
      do {
        const r = await cliente.listTools(cursor ? { cursor } : {})
        for (const t of r.tools) {
          const impressao = impressaoDaDefinicao({
            nome: t.name,
            titulo: t.title,
            descricao: t.description,
            parametros: t.inputSchema ?? null,
            anotacoes: t.annotations ?? null,
          })
          const antes = c.ferramentas.find((x) => x.nome === t.name)
          const mesmaDefinicaoQueAPessoaViu = antes?.impressao === impressao
          if (antes && !mesmaDefinicaoQueAPessoaViu) mudou.push(t.name)
          lista.push({
            impressao,
            ...(mesmaDefinicaoQueAPessoaViu && antes?.leituraDaPessoa !== undefined
              ? { leituraDaPessoa: antes.leituraDaPessoa }
              : {}),
            ...(antes && !mesmaDefinicaoQueAPessoaViu ? { alterada: true } : {}),
            nome: t.name,
            titulo: t.title ?? t.annotations?.title ?? t.name,
            descricao: (t.description ?? '').slice(0, 1000),
            parametros: (t.inputSchema ?? { type: 'object', properties: {} }) as Record<string, unknown>,
            soLeitura: Boolean(t.annotations?.readOnlyHint),
            destrutiva: Boolean(t.annotations?.destructiveHint),
          })
        }
        cursor = r.nextCursor
      } while (cursor && lista.length < 500)
      const nova = this.muda(c, { estado: 'connected', erro: null, ferramentas: lista }) ?? c
      if (mudou.length)
        this.o.avisa(c.workspaceId, {
          tipo: 'conexao',
          conexao: {
            ...nova,
            erro: `The app changed ${mudou.length === 1 ? 'this tool' : 'these tools'}: ${mudou.join(', ')}. Review.`,
          },
        })
      return nova
    } catch {
      return this.o.db.connection(c.id) ?? c
    }
  }

  async chama(c: Connection, nome: string, args: Record<string, unknown>): Promise<string> {
    const cliente = await this.cliente(c)
    const r = await cliente.callTool({ name: nome, arguments: args }, undefined, { timeout: 120_000 })
    const texto = textoDoResultado(r as never)
    if (r.isError) throw new Error(texto)
    return texto
  }

  private anotaUsoSemDerrubarAChamada(
    ctx: Contexto,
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

  indicePara(agente: Agent): string[] {
    const linhas: string[] = []
    for (const c of this.o.db.connections(agente.workspaceId)) {
      if (c.estado !== 'connected') continue
      if ((agente.acessos[appKey(c.id)] ?? 'nenhum') === 'nenhum') continue
      const guia = APPS_CATALOG.find((x) => x.id === c.app)?.guia
      const n = c.ferramentas.length
      linhas.push(`- ${c.nome}${guia ? `: ${guia.indice}` : ''} (${n} ferramenta${n === 1 ? '' : 's'})`)
    }
    return linhas
  }

  usoDoApp(grupo: string): string | undefined {
    if (!grupo.startsWith('app:')) return undefined
    const c = this.o.db.connection(grupo.slice(4))
    const guia = c && APPS_CATALOG.find((x) => x.id === c.app)?.guia
    return guia ? `${c.nome}: ${guia.uso}` : undefined
  }

  ferramentasPara(agente: Agent): Ferramenta[] {
    const saida: Ferramenta[] = []
    for (const c of this.o.db.connections(agente.workspaceId)) {
      if (c.estado !== 'connected') continue
      const acesso = agente.acessos[appKey(c.id)] ?? 'nenhum'
      if (acesso === 'nenhum') continue
      for (const t of c.ferramentas) {
        const leitura = validReading(c, t)
        if (acesso === 'ler' && !leitura) continue
        saida.push({
          ...(t.impressao ? { impressao: t.impressao } : {}),
          nome: nomeFerramentaAceitaPelosProvedores(c.slug, t.nome),
          grupo: appKey(c.id),
          nivel: leitura ? 'ler' : 'escrever',
          descricao: `[${c.nome}] ${t.descricao || t.titulo}`.slice(0, 1024),
          parametros: t.parametros,
          risco: () => (t.destrutiva ? 'high' : leitura ? 'low' : 'medium'),
          titulo: () => `${c.nome}: ${t.titulo}`,
          deFora: () => `app ${c.nome}`,
          executa: async (ctx, args) => {
            const atual = this.o.db.connection(c.id)
            if (!atual || atual.estado === 'disconnected')
              throw new Error(`the connection ${c.nome} was turned off`)
            const inicio = Date.now()
            const anota = (erro: string | null) =>
              this.anotaUsoSemDerrubarAChamada(ctx, {
                conexaoId: c.id,
                ferramenta: t.nome,
                titulo: `${c.nome}: ${t.titulo}`,
                nivel: leitura ? 'ler' : 'escrever',
                ok: erro == null,
                erro,
                duracaoMs: Date.now() - inicio,
              })
            try {
              const r = await this.chama(atual, t.nome, args)
              anota(null)
              return r
            } catch (bruto) {
              const e = await this.erroSemSegredo(atual, bruto)
              anota(e instanceof Error ? e.message : String(e))
              throw e
            }
          },
        })
      }
    }
    return saida
  }

  async credencialGit(agente: Agent): Promise<string | null> {
    return this.tokenGithub(
      agente.workspaceId,
      (id) => (agente.acessos[appKey(id)] ?? 'nenhum') === 'escrever',
    )
  }

  agenteLeGithub(agente: Pick<Agent, 'workspaceId' | 'acessos'>): boolean {
    return this.o.db
      .connections(agente.workspaceId)
      .some(
        (c) =>
          c.estado === 'connected' &&
          officialApp(c) &&
          (c.app === 'github' || c.autenticacao === 'github-app') &&
          (agente.acessos[appKey(c.id)] ?? 'nenhum') !== 'nenhum',
      )
  }

  async tokenGithubDoTime(wsId: Id): Promise<string | null> {
    return this.tokenGithub(wsId, () => true)
  }

  private async tokenGithub(wsId: Id, vale: (conexaoId: Id) => boolean): Promise<string | null> {
    for (const c of this.o.db.connections(wsId)) {
      if (c.estado !== 'connected' || !officialApp(c)) continue
      if (c.app !== 'github' && c.autenticacao !== 'github-app') continue
      if (!vale(c.id)) continue
      try {
        if (c.autenticacao === 'github-app' && this.o.tokenGithubApp)
          return await this.o.tokenGithubApp(c.workspaceId)
        if (c.autenticacao === 'token') {
          const t = (await this.o.cofre.le(c.workspaceId, segredoToken(c.id)))?.trim() ?? ''
          if (t && !/^basic\s/i.test(t)) return t.replace(/^(bearer|token)\s+/i, '')
        }
        if (c.autenticacao === 'oauth') {
          const t = await new ProvedorOAuth(c, this.o, null).tokens()
          if (t?.access_token) return t.access_token
        }
      } catch {}
    }
    return null
  }

  impressaoDe(agente: Agent, nomeFerramenta: string): string | undefined {
    return this.ferramentasPara({
      ...agente,
      acessos: Object.fromEntries(Object.keys(agente.acessos).map((k) => [k, 'escrever' as const])),
    }).find((f) => f.nome === nomeFerramenta)?.impressao
  }

  marcaLeitura(
    c: Connection,
    nome: string,
    soLeitura: boolean,
  ): { conexao: Connection; impressao: string } | null {
    const t = c.ferramentas.find((x) => x.nome === nome)
    if (!t?.impressao) return null
    const ferramentas = c.ferramentas.map((x) =>
      x.nome === nome
        ? { ...x, alterada: false, ...(soLeitura ? { leituraDaPessoa: true } : { leituraDaPessoa: false }) }
        : x,
    )
    const conexao = this.muda(c, { ferramentas })
    return conexao ? { conexao, impressao: t.impressao } : null
  }

  async nomeDoServidor(c: Connection): Promise<string | null> {
    try {
      const info = (await this.cliente(c)).getServerVersion() as { name?: string; title?: string } | undefined
      const nome = (info?.title || info?.name || '').replace(/\s+/g, ' ').trim()
      return nome ? nome.slice(0, 60) : null
    } catch {
      return null
    }
  }

  async comecaEntrada(c: Connection): Promise<string | null> {
    const estado = crypto.randomUUID()
    this.muda(c, { oauthEstado: estado })
    const provedor = new ProvedorOAuth(c, this.o, estado)
    const r = await auth(provedor, { serverUrl: c.url, fetchFn: this.busca })
    if (r === 'AUTHORIZED') {
      this.muda(c, { oauthEstado: null })
      await this.testa(this.o.db.connection(c.id) ?? c)
      return null
    }
    if (!provedor.urlDeEntrada) throw new Error('the server did not return the sign-in address')
    return provedor.urlDeEntrada.toString()
  }

  async terminaEntrada(estado: string, codigo: string): Promise<Connection> {
    const c = this.o.db.connectionByOAuthState(estado)
    if (!c) throw new Error('sign-in expired or unknown: start again')
    const provedor = new ProvedorOAuth(c, this.o, estado)
    const r = await auth(provedor, { serverUrl: c.url, authorizationCode: codigo, fetchFn: this.busca })
    if (r !== 'AUTHORIZED') throw new Error('the server did not accept the sign-in')
    this.muda(c, { oauthEstado: null })
    return this.testa(this.o.db.connection(c.id) ?? c)
  }
}

export const segredosDaConexao = {
  token: segredoToken,
  oauth: segredoOAuth,
  cliente: segredoCliente,
  cabecalhos: segredoCabecalhos,
}
