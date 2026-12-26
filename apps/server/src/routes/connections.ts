import { stdioConnections } from '@broto/config'
import { nomeDeHabilidade, STDIO_DESLIGADO, segredosDaConexao } from '@broto/engine'
import {
  APPS_CATALOG,
  appKey,
  argsWithoutSecret,
  type Connection,
  type ConnectionHeader,
  invalidHeader,
  urlWithoutSecret,
} from '@broto/types'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { body, ofWs, RequestError } from '../http/request'
import { listAcceptingOld } from '../http/schemas'

export function connectionsRoutes({
  w,
  cfg,
  db,
  cifra,
  avisa,
  apps,
  liga,
  githubApp,
  registraMudancaDaTela,
  exige,
}: RouteContext) {
  w.get('/connections', (c) => c.json(db.connections(c.get('workspace').id)))

  w.get('/connections/usages', (c) =>
    c.json(db.usageSummary(c.get('workspace').id, Date.now() - 7 * 86_400_000)),
  )

  w.get('/connections/:id/usages', (c) => {
    const connection = ofWs(db.connection(c.req.param('id')), c.get('workspace'))
    const limit = Number(c.req.query('limite') ?? 50)
    return c.json(db.connectionUsages(connection.id, Number.isFinite(limit) ? limit : 50))
  })

  w.get('/app-catalog', (c) => {
    const stdio = stdioConnections(cfg)
    return c.json({ stdio, apps: APPS_CATALOG.filter((x) => stdio || x.transporte !== 'stdio') })
  })

  const headerSchema = z
    .array(z.object({ nome: z.string().trim().max(100), valor: z.string().max(4000) }))
    .max(20)
  const checkHeaders = (list: ConnectionHeader[]) => {
    const seen = new Set<string>()
    for (const h of list) {
      const reason = invalidHeader(h)
      if (reason) throw new RequestError(400, reason)
      const k = h.nome.toLowerCase()
      if (seen.has(k)) throw new RequestError(400, 'The header {name} appears twice.', { name: h.nome })
      seen.add(k)
    }
  }
  const saveHeaders = async (connection: Connection, list: ConnectionHeader[]) => {
    if (list.length)
      db.saveSecret(
        connection.workspaceId,
        segredosDaConexao.cabecalhos(connection.id),
        await cifra.cifra(JSON.stringify(list.map((h) => ({ nome: h.nome.trim(), valor: h.valor })))),
      )
    else db.deleteSecret(connection.workspaceId, segredosDaConexao.cabecalhos(connection.id))
    return db.updateConnection(connection.id, { cabecalhos: list.map((h) => h.nome.trim()) }) ?? connection
  }

  const saveCredentials = async (
    connection: Connection,
    b: { token?: string | undefined; clienteId?: string | undefined; clienteSegredo?: string | undefined },
  ) => {
    if (b.token)
      db.saveSecret(
        connection.workspaceId,
        segredosDaConexao.token(connection.id),
        await cifra.cifra(b.token),
      )
    if (b.clienteId)
      db.saveSecret(
        connection.workspaceId,
        segredosDaConexao.cliente(connection.id),
        await cifra.cifra(
          JSON.stringify({
            client_id: b.clienteId,
            ...(b.clienteSegredo ? { client_secret: b.clienteSegredo } : {}),
          }),
        ),
      )
  }

  const requireHttps = (url: string) => {
    try {
      const u = new URL(url)
      if (u.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(u.hostname))
        throw new Error('https')
    } catch {
      throw new RequestError(400, 'The address must be https:// (or localhost).')
    }
  }

  const changeDestination = (connection: Connection, url: string | undefined, args: string[] | undefined) => {
    if (connection.transporte === 'http') {
      if (!url) return false
      try {
        return new URL(url).origin !== new URL(connection.url).origin
      } catch {
        return true
      }
    }
    return (
      (url !== undefined && url !== connection.url) ||
      (args !== undefined && JSON.stringify(args) !== JSON.stringify(connection.args))
    )
  }

  const requireStdio = () => {
    if (!stdioConnections(cfg)) throw new RequestError(400, STDIO_DESLIGADO)
  }

  const requestAccount = (error: string | null) =>
    Boolean(error && /\b40[13]\b|unauthori[sz]ed|forbidden|entre na sua conta|invalid_token/i.test(error))

  w.post('/connections', async (c) => {
    exige(c, 'apps.conectar')
    const ws = c.get('workspace')
    const b = await body(
      c,
      z.object({
        app: z.string().min(1).max(40),
        nome: z.string().trim().min(1).max(60).optional(),
        transporte: z.enum(['http', 'stdio']).optional(),
        url: z.string().trim().min(1).max(2000).optional(),
        args: z.array(z.string().max(500)).max(40).optional(),
        autenticacao: listAcceptingOld('connections.authentication', [
          'none',
          'token',
          'oauth',
          'github-app',
          'automatico',
        ]).optional(),
        cabecalhos: headerSchema.optional(),
        token: z.string().trim().min(1).max(4000).optional(),
        email: z.string().trim().email().max(254).optional(),
        modoToken: z.string().max(40).optional(),
        clienteId: z.string().trim().min(1).max(500).optional(),
        clienteSegredo: z.string().trim().min(1).max(500).optional(),
        agentes: z.array(z.string()).optional(),
      }),
    )
    const model = APPS_CATALOG.find((x) => x.id === b.app)
    if (!model && b.app !== 'mcp') throw new RequestError(400, 'Unknown app.')
    const transport = b.transporte ?? model?.transporte ?? 'http'
    const url = b.url ?? model?.url
    if (!url) throw new RequestError(400, 'Enter the server address or the command.')
    if (transport === 'stdio') requireStdio()
    if (transport === 'http') requireHttps(url)
    const mode = b.modoToken ? model?.modosToken?.find((x) => x.id === b.modoToken) : undefined
    if (b.modoToken && !mode) throw new RequestError(400, 'This app cannot connect that way.')
    if (mode) {
      if (!b.token) throw new RequestError(400, "Paste this app's token.")
      if (mode.email && !b.email) throw new RequestError(400, 'The account email is missing.')
      if (mode.email) b.token = `Basic ${Buffer.from(`${b.email}:${b.token}`).toString('base64')}`
      else if (/\s/.test(b.token)) throw new RequestError(400, 'Paste only the key, with no spaces.')
    } else if (b.email) throw new RequestError(400, 'Email only applies to API token sign-in.')
    const requested = mode ? 'token' : (b.autenticacao ?? model?.autenticacao ?? 'none')
    const automatico = requested === 'automatico'
    const authentication = automatico ? 'none' : requested
    if (authentication === 'token' && !b.token) throw new RequestError(400, "Paste this app's token.")
    if (b.cabecalhos?.length) {
      if (transport !== 'http')
        throw new RequestError(400, 'Headers only apply to apps connected by address (https).')
      checkHeaders(b.cabecalhos)
    }
    if (authentication === 'github-app') {
      if (b.app !== 'github' || b.url || b.transporte)
        throw new RequestError(400, "Broto's GitHub app only works for the catalog GitHub.")
      if ((await githubApp.estado(ws.id)).estado !== 'instalado')
        throw new RequestError(409, 'Create and install the GitHub app in Settings › GitHub first.')
    }
    const withoutName = !b.nome && !model
    const name =
      b.nome ??
      model?.nome ??
      (() => {
        try {
          return transport === 'http' ? new URL(url).hostname : url.split('/').pop() || 'App'
        } catch {
          return 'App'
        }
      })()
    let connection = db.createConnection({
      workspaceId: ws.id,
      app: b.app,
      nome: name,
      slug: db.freeSlug(
        ws.id,
        nomeDeHabilidade(b.app === 'mcp' ? name : b.app)
          .replace(/-/g, '_')
          .slice(0, 24),
      ),
      transporte: transport,
      url,
      args: b.args ?? model?.args ?? [],
      autenticacao: authentication,
    })
    await saveCredentials(connection, b)
    if (b.cabecalhos?.length) connection = await saveHeaders(connection, b.cabecalhos)
    for (const a of db.agents(ws.id)) {
      if (b.agentes && !b.agentes.includes(a.id)) continue
      const level = a.id === ws.ajustes.principalId ? 'write' : 'read'
      const fresh = db.updateAgent(a.id, { acessos: { ...a.acessos, [appKey(connection.id)]: level } })
      if (fresh) avisa(ws.id, { tipo: 'agente', agente: fresh })
    }
    db.register({
      workspaceId: ws.id,
      tipo: 'conexao.criada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Added the connection ${name}`,
      dados: {
        conexaoId: connection.id,
        app: b.app,
        transporte: transport,
        url: urlWithoutSecret(connection.url),
        args: argsWithoutSecret(connection.args),
        ...(connection.cabecalhos.length ? { cabecalhos: connection.cabecalhos } : {}),
      },
    })
    avisa(ws.id, { tipo: 'conexao', conexao: connection })
    let call = await liga(connection, c.get('pessoa').id)
    if (automatico && call.conexao.estado !== 'connected' && requestAccount(call.conexao.erro)) {
      const oauth = db.updateConnection(connection.id, { autenticacao: 'oauth', estado: 'new', erro: null })
      if (oauth) call = await liga(oauth, c.get('pessoa').id)
    }
    if (withoutName && call.conexao.estado === 'connected') {
      const fromServer = await apps.serverName(call.conexao)
      const renomeada = fromServer ? db.updateConnection(connection.id, { nome: fromServer }) : null
      if (renomeada) {
        call = { ...call, conexao: renomeada }
        avisa(ws.id, { tipo: 'conexao', conexao: renomeada })
      }
    }
    return c.json(call, 201)
  })

  w.post('/connections/:id/reconnect', async (c) => {
    exige(c, 'apps.conectar')
    const ws = c.get('workspace')
    let connection = ofWs(db.connection(c.req.param('id')), ws)
    const b = await body(
      c,
      z.object({
        token: z.string().trim().min(1).max(4000).optional(),
        email: z.string().trim().email().max(254).optional(),
        clienteId: z.string().trim().min(1).max(500).optional(),
        clienteSegredo: z.string().trim().min(1).max(500).optional(),
        cabecalhos: headerSchema.optional(),
      }),
    )
    if (connection.autenticacao === 'github-app' && (b.token || b.clienteId))
      throw new RequestError(400, 'The GitHub app connection signs in through the app, without a token.')
    if (b.token && connection.autenticacao !== 'token')
      throw new RequestError(400, 'This connection does not sign in with a token.')
    if (b.clienteId && connection.autenticacao !== 'oauth')
      throw new RequestError(400, 'Client ID only applies to OAuth sign-in.')
    if (b.token && /\s/.test(b.token)) throw new RequestError(400, 'Paste only the key, with no spaces.')
    const token =
      b.token && b.email ? `Basic ${Buffer.from(`${b.email}:${b.token}`).toString('base64')}` : b.token
    if (b.cabecalhos) {
      if (connection.transporte !== 'http')
        throw new RequestError(400, 'Headers only apply to apps connected by address (https).')
      checkHeaders(b.cabecalhos)
    }
    await apps.close(connection.id)
    await saveCredentials(connection, { token, clienteId: b.clienteId, clienteSegredo: b.clienteSegredo })
    if (b.cabecalhos) connection = await saveHeaders(connection, b.cabecalhos)
    if (connection.autenticacao === 'oauth') {
      db.deleteSecret(connection.workspaceId, segredosDaConexao.oauth(connection.id))
      connection =
        db.updateConnection(connection.id, { estado: 'needs-login', erro: null, oauthEstado: null }) ??
        connection
    }
    registraMudancaDaTela(c, {
      alvoTipo: 'conexao',
      alvoId: connection.id,
      alvoNome: connection.nome,
      acao: 'alterar',
      antes: { reconectada: false },
      depois: {
        reconectada: true,
        ...(b.token ? { credenciais: 'trocadas' } : {}),
        ...(b.clienteId ? { clienteOAuth: 'trocado' } : {}),
        ...(b.cabecalhos ? { cabecalhos: b.cabecalhos.map((h) => h.nome) } : {}),
      },
    })
    avisa(ws.id, { tipo: 'conexao', conexao: connection })
    return c.json(await liga(connection, c.get('pessoa').id))
  })

  w.patch('/connections/:id', async (c) => {
    exige(c, 'apps.conectar')
    const ws = c.get('workspace')
    const connection = ofWs(db.connection(c.req.param('id')), ws)
    const b = await body(
      c,
      z.object({
        nome: z.string().trim().min(1).max(60).optional(),
        url: z.string().trim().min(1).max(2000).optional(),
        args: z.array(z.string().max(500)).max(40).optional(),
        ligada: z.boolean().optional(),
        token: z.string().trim().min(1).max(4000).optional(),
        clienteId: z.string().trim().min(1).max(500).optional(),
        clienteSegredo: z.string().trim().min(1).max(500).optional(),
      }),
    )
    if (b.url && connection.transporte === 'http') requireHttps(b.url)
    if (connection.transporte === 'stdio' && (b.url !== undefined || b.args !== undefined)) requireStdio()
    if (connection.autenticacao === 'github-app' && (b.url !== undefined || b.args !== undefined || b.token))
      throw new RequestError(400, 'The GitHub app connection cannot change its address or take a token.')
    const newDestination = changeDestination(connection, b.url, b.args)
    if (newDestination) {
      for (const name of [
        segredosDaConexao.token,
        segredosDaConexao.oauth,
        segredosDaConexao.cliente,
        segredosDaConexao.cabecalhos,
      ])
        db.deleteSecret(connection.workspaceId, name(connection.id))
    }
    await saveCredentials(connection, b)
    await apps.close(connection.id)
    const withoutCredential =
      newDestination &&
      connection.autenticacao !== 'none' &&
      !(b.token && connection.autenticacao === 'token')
    let fresh = db.updateConnection(connection.id, {
      ...(newDestination ? { cabecalhos: [] } : {}),
      ...(b.nome ? { nome: b.nome } : {}),
      ...(b.url ? { url: b.url } : {}),
      ...(b.args ? { args: b.args } : {}),
      ...(b.ligada === false
        ? { estado: 'disconnected' as const }
        : withoutCredential
          ? {
              estado: 'needs-login' as const,
              erro: 'The address changed. Connect again for this destination.',
              ...(connection.autenticacao === 'oauth' ? { oauthEstado: null } : {}),
            }
          : {}),
    })
    if (
      fresh &&
      !withoutCredential &&
      (b.ligada === true || ((b.token || b.url || b.args) && fresh.autenticacao !== 'oauth'))
    )
      fresh = await apps.test(fresh)
    const changedUrl = b.url !== undefined && b.url !== connection.url
    const changedArgs = b.args !== undefined && JSON.stringify(b.args) !== JSON.stringify(connection.args)
    const change = {
      ...(b.nome && b.nome !== connection.nome ? { nome: b.nome } : {}),
      ...(b.ligada !== undefined ? { ligada: b.ligada } : {}),
      ...(changedUrl && b.url ? { url: urlWithoutSecret(b.url) } : {}),
      ...(changedArgs && b.args ? { args: argsWithoutSecret(b.args) } : {}),
      ...(newDestination ? { credenciais: b.token ? 'trocadas' : 'apagadas' } : {}),
    }
    if (Object.keys(change).length)
      registraMudancaDaTela(c, {
        alvoTipo: 'conexao',
        alvoId: connection.id,
        alvoNome: connection.nome,
        acao: 'alterar',
        antes: {
          ...('nome' in change ? { nome: connection.nome } : {}),
          ...('ligada' in change ? { ligada: connection.estado !== 'disconnected' } : {}),
          ...(changedUrl ? { url: urlWithoutSecret(connection.url) } : {}),
          ...(changedArgs ? { args: argsWithoutSecret(connection.args) } : {}),
        },
        depois: change,
      })
    if (fresh) avisa(ws.id, { tipo: 'conexao', conexao: fresh })
    return c.json(fresh)
  })

  w.put('/connections/:id/tools/:nome/read', async (c) => {
    exige(c, 'apps.conectar')
    const connection = ofWs(db.connection(c.req.param('id')), c.get('workspace'))
    const b = await body(
      c,
      z.object({ soLeitura: z.boolean(), impressao: z.string().trim().min(1).max(200) }),
    )
    const name = c.req.param('nome')
    const current = connection.ferramentas.find((x) => x.nome === name)
    if (!current?.impressao) throw new RequestError(404, 'Tool not found in this app.')
    if (current.impressao !== b.impressao)
      throw new RequestError(409, 'The app changed that tool. Check again before marking it.')
    const done = apps.readingMark(connection, name, b.soLeitura)
    if (!done) throw new RequestError(404, 'Tool not found in this app.')
    registraMudancaDaTela(c, {
      alvoTipo: 'conexao',
      alvoId: connection.id,
      alvoNome: connection.nome,
      acao: 'alterar',
      antes: {
        ferramenta: name,
        soLeitura: Boolean(connection.ferramentas.find((x) => x.nome === name)?.leituraDaPessoa),
      },
      depois: { ferramenta: name, soLeitura: b.soLeitura, impressao: done.impressao },
    })
    return c.json(done.conexao)
  })

  w.post('/connections/:id/test', async (c) => {
    exige(c, 'apps.conectar')
    const connection = ofWs(db.connection(c.req.param('id')), c.get('workspace'))
    return c.json(await liga(connection, c.get('pessoa').id))
  })

  w.delete('/connections/:id', async (c) => {
    exige(c, 'apps.conectar')
    const ws = c.get('workspace')
    const connection = ofWs(db.connection(c.req.param('id')), ws)
    await apps.close(connection.id)
    db.deleteConnection(connection.id)
    registraMudancaDaTela(c, {
      alvoTipo: 'conexao',
      alvoId: connection.id,
      alvoNome: connection.nome,
      acao: 'apagar',
      antes: { nome: connection.nome, app: connection.app },
      depois: { apagada: true },
    })
    for (const a of db.agents(ws.id, true)) {
      if (!(appKey(connection.id) in a.acessos)) continue
      const { [appKey(connection.id)]: _, ...resto } = a.acessos
      const fresh = db.updateAgent(a.id, { acessos: resto })
      if (fresh) avisa(ws.id, { tipo: 'agente', agente: fresh })
    }
    db.register({
      workspaceId: ws.id,
      tipo: 'conexao.apagada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Removed the connection ${connection.nome}`,
      dados: { conexaoId: connection.id },
    })
    avisa(ws.id, { tipo: 'conexao', conexao: connection, removida: true })
    return c.json({ ok: true })
  })
}
