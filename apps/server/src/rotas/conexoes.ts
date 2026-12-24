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

export function rotas({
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
    const conexao = ofWs(db.connection(c.req.param('id')), c.get('workspace'))
    const limite = Number(c.req.query('limite') ?? 50)
    return c.json(db.connectionUsages(conexao.id, Number.isFinite(limite) ? limite : 50))
  })

  w.get('/app-catalog', (c) => {
    const stdio = stdioConnections(cfg)
    return c.json({ stdio, apps: APPS_CATALOG.filter((x) => stdio || x.transporte !== 'stdio') })
  })

  const esquemaCabecalhos = z
    .array(z.object({ nome: z.string().trim().max(100), valor: z.string().max(4000) }))
    .max(20)
  const confereCabecalhos = (lista: ConnectionHeader[]) => {
    const vistos = new Set<string>()
    for (const h of lista) {
      const motivo = invalidHeader(h)
      if (motivo) throw new RequestError(400, motivo)
      const k = h.nome.toLowerCase()
      if (vistos.has(k)) throw new RequestError(400, 'The header {name} appears twice.', { name: h.nome })
      vistos.add(k)
    }
  }
  const guardaCabecalhos = async (conexao: Connection, lista: ConnectionHeader[]) => {
    if (lista.length)
      db.saveSecret(
        conexao.workspaceId,
        segredosDaConexao.cabecalhos(conexao.id),
        await cifra.cifra(JSON.stringify(lista.map((h) => ({ nome: h.nome.trim(), valor: h.valor })))),
      )
    else db.deleteSecret(conexao.workspaceId, segredosDaConexao.cabecalhos(conexao.id))
    return db.updateConnection(conexao.id, { cabecalhos: lista.map((h) => h.nome.trim()) }) ?? conexao
  }

  const guardaCredenciais = async (
    conexao: Connection,
    b: { token?: string | undefined; clienteId?: string | undefined; clienteSegredo?: string | undefined },
  ) => {
    if (b.token)
      db.saveSecret(conexao.workspaceId, segredosDaConexao.token(conexao.id), await cifra.cifra(b.token))
    if (b.clienteId)
      db.saveSecret(
        conexao.workspaceId,
        segredosDaConexao.cliente(conexao.id),
        await cifra.cifra(
          JSON.stringify({
            client_id: b.clienteId,
            ...(b.clienteSegredo ? { client_secret: b.clienteSegredo } : {}),
          }),
        ),
      )
  }

  const exigeHttps = (url: string) => {
    try {
      const u = new URL(url)
      if (u.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(u.hostname))
        throw new Error('https')
    } catch {
      throw new RequestError(400, 'The address must be https:// (or localhost).')
    }
  }

  const mudaDestino = (conexao: Connection, url: string | undefined, args: string[] | undefined) => {
    if (conexao.transporte === 'http') {
      if (!url) return false
      try {
        return new URL(url).origin !== new URL(conexao.url).origin
      } catch {
        return true
      }
    }
    return (
      (url !== undefined && url !== conexao.url) ||
      (args !== undefined && JSON.stringify(args) !== JSON.stringify(conexao.args))
    )
  }

  const exigeStdio = () => {
    if (!stdioConnections(cfg)) throw new RequestError(400, STDIO_DESLIGADO)
  }

  const pedeConta = (erro: string | null) =>
    Boolean(erro && /\b40[13]\b|unauthori[sz]ed|forbidden|entre na sua conta|invalid_token/i.test(erro))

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
        cabecalhos: esquemaCabecalhos.optional(),
        token: z.string().trim().min(1).max(4000).optional(),
        email: z.string().trim().email().max(254).optional(),
        modoToken: z.string().max(40).optional(),
        clienteId: z.string().trim().min(1).max(500).optional(),
        clienteSegredo: z.string().trim().min(1).max(500).optional(),
        agentes: z.array(z.string()).optional(),
      }),
    )
    const modelo = APPS_CATALOG.find((x) => x.id === b.app)
    if (!modelo && b.app !== 'mcp') throw new RequestError(400, 'Unknown app.')
    const transporte = b.transporte ?? modelo?.transporte ?? 'http'
    const url = b.url ?? modelo?.url
    if (!url) throw new RequestError(400, 'Enter the server address or the command.')
    if (transporte === 'stdio') exigeStdio()
    if (transporte === 'http') exigeHttps(url)
    const modo = b.modoToken ? modelo?.modosToken?.find((x) => x.id === b.modoToken) : undefined
    if (b.modoToken && !modo) throw new RequestError(400, 'This app cannot connect that way.')
    if (modo) {
      if (!b.token) throw new RequestError(400, "Paste this app's token.")
      if (modo.email && !b.email) throw new RequestError(400, 'The account email is missing.')
      if (modo.email) b.token = `Basic ${Buffer.from(`${b.email}:${b.token}`).toString('base64')}`
      else if (/\s/.test(b.token)) throw new RequestError(400, 'Paste only the key, with no spaces.')
    } else if (b.email) throw new RequestError(400, 'Email only applies to API token sign-in.')
    const pedida = modo ? 'token' : (b.autenticacao ?? modelo?.autenticacao ?? 'none')
    const automatico = pedida === 'automatico'
    const autenticacao = automatico ? 'none' : pedida
    if (autenticacao === 'token' && !b.token) throw new RequestError(400, "Paste this app's token.")
    if (b.cabecalhos?.length) {
      if (transporte !== 'http')
        throw new RequestError(400, 'Headers only apply to apps connected by address (https).')
      confereCabecalhos(b.cabecalhos)
    }
    if (autenticacao === 'github-app') {
      if (b.app !== 'github' || b.url || b.transporte)
        throw new RequestError(400, "Broto's GitHub app only works for the catalog GitHub.")
      if ((await githubApp.estado(ws.id)).estado !== 'instalado')
        throw new RequestError(409, 'Create and install the GitHub app in Settings › GitHub first.')
    }
    const semNome = !b.nome && !modelo
    const nome =
      b.nome ??
      modelo?.nome ??
      (() => {
        try {
          return transporte === 'http' ? new URL(url).hostname : url.split('/').pop() || 'App'
        } catch {
          return 'App'
        }
      })()
    let conexao = db.createConnection({
      workspaceId: ws.id,
      app: b.app,
      nome,
      slug: db.freeSlug(
        ws.id,
        nomeDeHabilidade(b.app === 'mcp' ? nome : b.app)
          .replace(/-/g, '_')
          .slice(0, 24),
      ),
      transporte,
      url,
      args: b.args ?? modelo?.args ?? [],
      autenticacao,
    })
    await guardaCredenciais(conexao, b)
    if (b.cabecalhos?.length) conexao = await guardaCabecalhos(conexao, b.cabecalhos)
    for (const a of db.agents(ws.id)) {
      if (b.agentes && !b.agentes.includes(a.id)) continue
      const nivel = a.id === ws.ajustes.principalId ? 'escrever' : 'ler'
      const novo = db.updateAgent(a.id, { acessos: { ...a.acessos, [appKey(conexao.id)]: nivel } })
      if (novo) avisa(ws.id, { tipo: 'agente', agente: novo })
    }
    db.register({
      workspaceId: ws.id,
      tipo: 'conexao.criada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Added the connection ${nome}`,
      dados: {
        conexaoId: conexao.id,
        app: b.app,
        transporte,
        url: urlWithoutSecret(conexao.url),
        args: argsWithoutSecret(conexao.args),
        ...(conexao.cabecalhos.length ? { cabecalhos: conexao.cabecalhos } : {}),
      },
    })
    avisa(ws.id, { tipo: 'conexao', conexao })
    let ligacao = await liga(conexao)
    if (automatico && ligacao.conexao.estado !== 'connected' && pedeConta(ligacao.conexao.erro)) {
      const oauth = db.updateConnection(conexao.id, { autenticacao: 'oauth', estado: 'new', erro: null })
      if (oauth) ligacao = await liga(oauth)
    }
    if (semNome && ligacao.conexao.estado === 'connected') {
      const doServidor = await apps.serverName(ligacao.conexao)
      const renomeada = doServidor ? db.updateConnection(conexao.id, { nome: doServidor }) : null
      if (renomeada) {
        ligacao = { ...ligacao, conexao: renomeada }
        avisa(ws.id, { tipo: 'conexao', conexao: renomeada })
      }
    }
    return c.json(ligacao, 201)
  })

  w.post('/connections/:id/reconnect', async (c) => {
    exige(c, 'apps.conectar')
    const ws = c.get('workspace')
    let conexao = ofWs(db.connection(c.req.param('id')), ws)
    const b = await body(
      c,
      z.object({
        token: z.string().trim().min(1).max(4000).optional(),
        email: z.string().trim().email().max(254).optional(),
        clienteId: z.string().trim().min(1).max(500).optional(),
        clienteSegredo: z.string().trim().min(1).max(500).optional(),
        cabecalhos: esquemaCabecalhos.optional(),
      }),
    )
    if (conexao.autenticacao === 'github-app' && (b.token || b.clienteId))
      throw new RequestError(400, 'The GitHub app connection signs in through the app, without a token.')
    if (b.token && conexao.autenticacao !== 'token')
      throw new RequestError(400, 'This connection does not sign in with a token.')
    if (b.clienteId && conexao.autenticacao !== 'oauth')
      throw new RequestError(400, 'Client ID only applies to OAuth sign-in.')
    if (b.token && /\s/.test(b.token)) throw new RequestError(400, 'Paste only the key, with no spaces.')
    const token =
      b.token && b.email ? `Basic ${Buffer.from(`${b.email}:${b.token}`).toString('base64')}` : b.token
    if (b.cabecalhos) {
      if (conexao.transporte !== 'http')
        throw new RequestError(400, 'Headers only apply to apps connected by address (https).')
      confereCabecalhos(b.cabecalhos)
    }
    await apps.close(conexao.id)
    await guardaCredenciais(conexao, { token, clienteId: b.clienteId, clienteSegredo: b.clienteSegredo })
    if (b.cabecalhos) conexao = await guardaCabecalhos(conexao, b.cabecalhos)
    if (conexao.autenticacao === 'oauth') {
      db.deleteSecret(conexao.workspaceId, segredosDaConexao.oauth(conexao.id))
      conexao =
        db.updateConnection(conexao.id, { estado: 'needs-login', erro: null, oauthEstado: null }) ?? conexao
    }
    registraMudancaDaTela(c, {
      alvoTipo: 'conexao',
      alvoId: conexao.id,
      alvoNome: conexao.nome,
      acao: 'alterar',
      antes: { reconectada: false },
      depois: {
        reconectada: true,
        ...(b.token ? { credenciais: 'trocadas' } : {}),
        ...(b.clienteId ? { clienteOAuth: 'trocado' } : {}),
        ...(b.cabecalhos ? { cabecalhos: b.cabecalhos.map((h) => h.nome) } : {}),
      },
    })
    avisa(ws.id, { tipo: 'conexao', conexao })
    return c.json(await liga(conexao))
  })

  w.patch('/connections/:id', async (c) => {
    exige(c, 'apps.conectar')
    const ws = c.get('workspace')
    const conexao = ofWs(db.connection(c.req.param('id')), ws)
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
    if (b.url && conexao.transporte === 'http') exigeHttps(b.url)
    if (conexao.transporte === 'stdio' && (b.url !== undefined || b.args !== undefined)) exigeStdio()
    if (conexao.autenticacao === 'github-app' && (b.url !== undefined || b.args !== undefined || b.token))
      throw new RequestError(400, 'The GitHub app connection cannot change its address or take a token.')
    const destinoNovo = mudaDestino(conexao, b.url, b.args)
    if (destinoNovo) {
      for (const nome of [
        segredosDaConexao.token,
        segredosDaConexao.oauth,
        segredosDaConexao.cliente,
        segredosDaConexao.cabecalhos,
      ])
        db.deleteSecret(conexao.workspaceId, nome(conexao.id))
    }
    await guardaCredenciais(conexao, b)
    await apps.close(conexao.id)
    const semCredencial =
      destinoNovo && conexao.autenticacao !== 'none' && !(b.token && conexao.autenticacao === 'token')
    let nova = db.updateConnection(conexao.id, {
      ...(destinoNovo ? { cabecalhos: [] } : {}),
      ...(b.nome ? { nome: b.nome } : {}),
      ...(b.url ? { url: b.url } : {}),
      ...(b.args ? { args: b.args } : {}),
      ...(b.ligada === false
        ? { estado: 'disconnected' as const }
        : semCredencial
          ? {
              estado: 'needs-login' as const,
              erro: 'The address changed. Connect again for this destination.',
              ...(conexao.autenticacao === 'oauth' ? { oauthEstado: null } : {}),
            }
          : {}),
    })
    if (
      nova &&
      !semCredencial &&
      (b.ligada === true || ((b.token || b.url || b.args) && nova.autenticacao !== 'oauth'))
    )
      nova = await apps.test(nova)
    const mudouUrl = b.url !== undefined && b.url !== conexao.url
    const mudouArgs = b.args !== undefined && JSON.stringify(b.args) !== JSON.stringify(conexao.args)
    const muda = {
      ...(b.nome && b.nome !== conexao.nome ? { nome: b.nome } : {}),
      ...(b.ligada !== undefined ? { ligada: b.ligada } : {}),
      ...(mudouUrl && b.url ? { url: urlWithoutSecret(b.url) } : {}),
      ...(mudouArgs && b.args ? { args: argsWithoutSecret(b.args) } : {}),
      ...(destinoNovo ? { credenciais: b.token ? 'trocadas' : 'apagadas' } : {}),
    }
    if (Object.keys(muda).length)
      registraMudancaDaTela(c, {
        alvoTipo: 'conexao',
        alvoId: conexao.id,
        alvoNome: conexao.nome,
        acao: 'alterar',
        antes: {
          ...('nome' in muda ? { nome: conexao.nome } : {}),
          ...('ligada' in muda ? { ligada: conexao.estado !== 'disconnected' } : {}),
          ...(mudouUrl ? { url: urlWithoutSecret(conexao.url) } : {}),
          ...(mudouArgs ? { args: argsWithoutSecret(conexao.args) } : {}),
        },
        depois: muda,
      })
    if (nova) avisa(ws.id, { tipo: 'conexao', conexao: nova })
    return c.json(nova)
  })

  w.put('/connections/:id/tools/:nome/read', async (c) => {
    exige(c, 'apps.conectar')
    const conexao = ofWs(db.connection(c.req.param('id')), c.get('workspace'))
    const b = await body(
      c,
      z.object({ soLeitura: z.boolean(), impressao: z.string().trim().min(1).max(200) }),
    )
    const nome = c.req.param('nome')
    const atual = conexao.ferramentas.find((x) => x.nome === nome)
    if (!atual?.impressao) throw new RequestError(404, 'Tool not found in this app.')
    if (atual.impressao !== b.impressao)
      throw new RequestError(409, 'The app changed that tool. Check again before marking it.')
    const feita = apps.readingMark(conexao, nome, b.soLeitura)
    if (!feita) throw new RequestError(404, 'Tool not found in this app.')
    registraMudancaDaTela(c, {
      alvoTipo: 'conexao',
      alvoId: conexao.id,
      alvoNome: conexao.nome,
      acao: 'alterar',
      antes: {
        ferramenta: nome,
        soLeitura: Boolean(conexao.ferramentas.find((x) => x.nome === nome)?.leituraDaPessoa),
      },
      depois: { ferramenta: nome, soLeitura: b.soLeitura, impressao: feita.impressao },
    })
    return c.json(feita.conexao)
  })

  w.post('/connections/:id/test', async (c) => {
    const conexao = ofWs(db.connection(c.req.param('id')), c.get('workspace'))
    return c.json(await liga(conexao))
  })

  w.delete('/connections/:id', async (c) => {
    exige(c, 'apps.conectar')
    const ws = c.get('workspace')
    const conexao = ofWs(db.connection(c.req.param('id')), ws)
    await apps.close(conexao.id)
    db.deleteConnection(conexao.id)
    registraMudancaDaTela(c, {
      alvoTipo: 'conexao',
      alvoId: conexao.id,
      alvoNome: conexao.nome,
      acao: 'apagar',
      antes: { nome: conexao.nome, app: conexao.app },
      depois: { apagada: true },
    })
    for (const a of db.agents(ws.id, true)) {
      if (!(appKey(conexao.id) in a.acessos)) continue
      const { [appKey(conexao.id)]: _, ...resto } = a.acessos
      const novo = db.updateAgent(a.id, { acessos: resto })
      if (novo) avisa(ws.id, { tipo: 'agente', agente: novo })
    }
    db.register({
      workspaceId: ws.id,
      tipo: 'conexao.apagada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Removed the connection ${conexao.nome}`,
      dados: { conexaoId: conexao.id },
    })
    avisa(ws.id, { tipo: 'conexao', conexao, removida: true })
    return c.json({ ok: true })
  })
}
