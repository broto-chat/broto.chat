import type { Banco } from '@broto/db'
import type { Id } from '@broto/tipos'
import { leEventoGithub } from '@broto/tipos'
import type { Context } from 'hono'
import type { Cifra } from '../cifra'
import {
  API,
  assinaturaValida,
  type Credenciais,
  type EstadoGithubApp,
  Estados,
  EVENTOS_GITHUB,
  HEADERS_API,
  type Instalacao,
  jwtDoApp,
  PERMISSOES_GITHUB,
  SEGREDO_GITHUB_APP,
  SEGREDO_GITHUB_INSTALACAO,
  urlPublicaValida,
} from '../githubApp'
import type { Contexto, Roteador } from '../http/contexto'
import { tr } from '../http/idioma'
import { ErroPedido, type Vars } from '../http/pedido'
import { Limitador, recusaComEspera } from '../limite'
import { aleatorio } from '../sso'

const TETO_WEBHOOK = 1_000_000

type Rotas = Roteador

interface OpcoesGithubApp {
  app: Rotas
  w: Rotas
  db: Banco
  cifra: Cifra
  publico: string
  buscaGithub: typeof fetch
  ipDe?: (c: Context) => string
  erro: new (status: 400 | 401 | 403 | 404 | 409 | 502, mensagem: string) => Error
  aoInstalar?: (ws: Id, quem: Id) => void
  aoEvento?: (ws: Id, tipo: string, payload: unknown) => void
}

function rotasGithubApp(o: OpcoesGithubApp) {
  const { app, w, db, cifra, publico, erro: Erro } = o
  const gh = o.buscaGithub
  const base = publico.replace(/\/$/, '')
  const pendentes = new Estados()
  const erros = new Map<Id, string>()
  const tokens = new Map<Id, { token: string; ate: number }>()
  const limiteWebhook = new Limitador(20, 60_000)
  const recusaEm = new Map<Id, number>()
  const entregas = new Map<string, number>()

  type Ctx = Context<{ Variables: Vars }>

  const exigeDono = (c: Ctx) => {
    if (c.get('cargo') !== 'dono') throw new Erro(403, "Only this server's owner can connect GitHub.")
  }
  const exigeUrlPublica = () => {
    if (!urlPublicaValida(publico))
      throw new Erro(
        400,
        'GitHub needs to call this server: set PUBLIC_URL to a public https address. Meanwhile, use the gh on your machine through the Claude Code bridge.',
      )
  }
  const rastro = (
    ws: Id,
    tipo: string,
    resumo: string,
    quem: Id | null,
    dados: Record<string, unknown> = {},
  ) =>
    db.registra({
      workspaceId: ws,
      tipo,
      atorTipo: quem ? 'pessoa' : 'sistema',
      atorId: quem,
      resumo,
      dados,
    })

  const credenciais = async (ws: Id): Promise<Credenciais | null> => {
    const v = db.segredo(ws, SEGREDO_GITHUB_APP)
    return v ? (JSON.parse(await cifra.decifra(v)) as Credenciais) : null
  }
  const instalacao = async (ws: Id): Promise<Instalacao | null> => {
    const v = db.segredo(ws, SEGREDO_GITHUB_INSTALACAO)
    return v ? (JSON.parse(await cifra.decifra(v)) as Instalacao) : null
  }

  const pedeGithub = async (caminho: string, init: RequestInit & { jwt?: string; token?: string }) => {
    const { jwt, token, ...resto } = init
    const r = await gh(`${API}${caminho}`, {
      ...resto,
      headers: {
        ...HEADERS_API,
        ...(jwt ? { authorization: `Bearer ${jwt}` } : token ? { authorization: `Bearer ${token}` } : {}),
        ...(resto.headers as Record<string, string> | undefined),
      },
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null)
    if (!r) throw new Erro(502, 'Could not reach GitHub right now. Try again in a moment.')
    return r
  }

  const emissoes = new Map<Id, Promise<string>>()
  const tokenDeInstalacao = (ws: Id): Promise<string> => {
    const em = tokens.get(ws)
    if (em && em.ate - Date.now() > 15 * 60_000) return Promise.resolve(em.token)
    const andando = emissoes.get(ws)
    if (andando) return andando
    const nova = emiteToken(ws).finally(() => emissoes.delete(ws))
    emissoes.set(ws, nova)
    return nova
  }
  const emiteToken = async (ws: Id): Promise<string> => {
    const cred = await credenciais(ws)
    const inst = await instalacao(ws)
    if (!cred || !inst) throw new Erro(409, 'GitHub is not connected to this workspace yet.')
    const r = await pedeGithub(`/app/installations/${inst.id}/access_tokens`, {
      method: 'POST',
      jwt: jwtDoApp(cred.appId, cred.pem),
    })
    if (!r.ok) {
      erros.set(ws, 'GitHub refused to issue the token. Check that the app is still installed.')
      throw new Erro(502, 'GitHub refused to issue the installation token.')
    }
    const j = (await r.json()) as { token?: string; expires_at?: string }
    if (!j.token) throw new Erro(502, 'GitHub answered without a token.')
    erros.delete(ws)
    tokens.set(ws, {
      token: j.token,
      ate: j.expires_at ? Date.parse(j.expires_at) : Date.now() + 55 * 60_000,
    })
    rastro(ws, 'github.token_emitido', 'Issued a GitHub installation token', null, {
      instalacaoId: inst.id,
    })
    return j.token
  }

  const estadoDe = async (ws: Id, t: (texto: string) => string = (x) => x): Promise<EstadoGithubApp> => {
    const cred = await credenciais(ws)
    const inst = await instalacao(ws)
    const publicoOk = urlPublicaValida(publico)
    const erroAtual = erros.get(ws) ? t(erros.get(ws) as string) : null
    return {
      estado: erroAtual ? 'erro' : inst ? 'instalado' : cred ? 'criado' : 'nao_criado',
      podeConectar: publicoOk,
      motivo: publicoOk
        ? null
        : t('GitHub needs to call this server: set PUBLIC_URL to a public https address.'),
      app: cred ? { id: cred.appId, slug: cred.slug } : null,
      instalacao: inst,
      erro: erroAtual,
    }
  }

  const volta = (ws: Id, ok: boolean, texto: string) =>
    `${base}/w/${ws}/ajustes/apps/github?github=${ok ? 'ok' : 'erro'}&mensagem=${encodeURIComponent(texto)}`

  w.get('/github-app', async (c) => c.json(await estadoDe(c.get('workspace').id, (x) => tr(c, x))))

  w.post('/github-app/manifest', async (c) => {
    exigeDono(c)
    exigeUrlPublica()
    const ws = c.get('workspace')
    if (await credenciais(ws.id))
      throw new Erro(409, 'The app was already created. Disconnect before creating another.')
    const corpo = (await c.req.json().catch(() => ({}))) as { organizacao?: string }
    const org = corpo.organizacao?.trim()
    if (org && !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(org))
      throw new Erro(400, 'The organization name does not look right.')
    const quem = c.get('pessoa').id
    const state = pendentes.guarda({ pessoaId: quem, workspaceId: ws.id, tipo: 'manifest' })
    const manifest = {
      name: `broto-${aleatorio(4)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, 'x')}`.slice(0, 34),
      url: base,
      redirect_url: `${base}/api/w/${ws.id}/github-app/callback`,
      setup_url: `${base}/api/w/${ws.id}/github-app/instalada`,
      hook_attributes: { url: `${base}/api/github-app/${ws.id}/webhook`, active: true },
      public: false,
      default_permissions: PERMISSOES_GITHUB,
      default_events: [...EVENTOS_GITHUB],
    }
    rastro(ws.id, 'github.manifest_criado', 'Started connecting GitHub (manifest built)', quem)
    return c.json({
      acao: org
        ? `https://github.com/organizations/${org}/settings/apps/new?state=${state}`
        : `https://github.com/settings/apps/new?state=${state}`,
      manifest,
    })
  })

  w.get('/github-app/callback', async (c) => {
    exigeDono(c)
    const ws = c.get('workspace')
    const quem = c.get('pessoa').id
    const code = c.req.query('code') ?? ''
    const p = pendentes.pega(c.req.query('state') ?? '')
    if (!p || p.tipo !== 'manifest' || p.pessoaId !== quem || p.workspaceId !== ws.id || !code) {
      rastro(ws.id, 'github.state_recusado', 'Refused a GitHub return with an invalid state', quem, {
        etapa: 'callback',
      })
      return c.redirect(
        volta(ws.id, false, tr(c, 'That GitHub return is no longer valid. Start again.')),
        302,
      )
    }
    const r = await pedeGithub(`/app-manifests/${encodeURIComponent(code)}/conversions`, { method: 'POST' })
    if (!r.ok) {
      rastro(ws.id, 'github.app_falhou', 'GitHub refused the manifest code', quem, { status: r.status })
      return c.redirect(volta(ws.id, false, tr(c, 'GitHub refused the code. Start again.')), 302)
    }
    const j = (await r.json()) as {
      id?: number
      slug?: string
      client_id?: string
      client_secret?: string
      pem?: string
      webhook_secret?: string
    }
    if (!j.id || !j.slug || !j.pem)
      return c.redirect(volta(ws.id, false, tr(c, 'GitHub answered incompletely.')), 302)
    const cred: Credenciais = {
      appId: j.id,
      slug: j.slug,
      clientId: j.client_id ?? '',
      clientSecret: j.client_secret ?? '',
      pem: j.pem,
      webhookSecret: j.webhook_secret ?? '',
    }
    db.guardaSegredo(ws.id, SEGREDO_GITHUB_APP, await cifra.cifra(JSON.stringify(cred)))
    erros.delete(ws.id)
    rastro(ws.id, 'github.app_criado', `Created the app ${cred.slug} on GitHub`, quem, {
      appId: cred.appId,
      slug: cred.slug,
    })
    return c.redirect(
      volta(ws.id, true, tr(c, 'App created. It still needs to be installed on the repositories.')),
      302,
    )
  })

  w.post('/github-app/instalar', async (c) => {
    exigeDono(c)
    exigeUrlPublica()
    const ws = c.get('workspace')
    const cred = await credenciais(ws.id)
    if (!cred) throw new Erro(409, 'Create the app before installing.')
    const state = pendentes.guarda({ pessoaId: c.get('pessoa').id, workspaceId: ws.id, tipo: 'instalar' })
    return c.json({ acao: `https://github.com/apps/${cred.slug}/installations/new?state=${state}` })
  })

  w.get('/github-app/instalada', async (c) => {
    exigeDono(c)
    const ws = c.get('workspace')
    const quem = c.get('pessoa').id
    const p = pendentes.pega(c.req.query('state') ?? '')
    const id = Number(c.req.query('installation_id'))
    if (
      !p ||
      p.tipo !== 'instalar' ||
      p.pessoaId !== quem ||
      p.workspaceId !== ws.id ||
      !Number.isInteger(id) ||
      id <= 0
    ) {
      rastro(ws.id, 'github.state_recusado', 'Refused a GitHub return with an invalid state', quem, {
        etapa: 'instalacao',
      })
      return c.redirect(
        volta(ws.id, false, tr(c, 'That GitHub return is no longer valid. Start again.')),
        302,
      )
    }
    const cred = await credenciais(ws.id)
    if (!cred) return c.redirect(volta(ws.id, false, tr(c, 'Create the app before installing.')), 302)
    const r = await pedeGithub(`/app/installations/${id}`, { jwt: jwtDoApp(cred.appId, cred.pem) })
    if (!r.ok) return c.redirect(volta(ws.id, false, tr(c, 'GitHub did not confirm the installation.')), 302)
    const j = (await r.json()) as { app_id?: number; account?: { login?: string } }
    if (j.app_id !== cred.appId) {
      rastro(
        ws.id,
        'github.state_recusado',
        'Refused an installation that does not belong to the app',
        quem,
        {
          etapa: 'instalacao',
        },
      )
      return c.redirect(
        volta(ws.id, false, tr(c, "That installation does not belong to the server's app.")),
        302,
      )
    }
    const conta = j.account?.login ?? ''
    db.guardaSegredo(ws.id, SEGREDO_GITHUB_INSTALACAO, await cifra.cifra(JSON.stringify({ id, conta })))
    tokens.delete(ws.id)
    erros.delete(ws.id)
    rastro(ws.id, 'github.instalado', `Installed the app on ${conta || 'an account'}`, quem, {
      instalacaoId: id,
      conta,
    })
    o.aoInstalar?.(ws.id, quem)
    return c.redirect(volta(ws.id, true, tr(c, 'GitHub connected.')), 302)
  })

  w.post('/github-app/testar', async (c) => {
    exigeDono(c)
    const ws = c.get('workspace')
    const token = await tokenDeInstalacao(ws.id)
    const r = await pedeGithub('/installation/repositories?per_page=100', { token })
    if (!r.ok) throw new Erro(502, 'GitHub did not list the repositories.')
    const j = (await r.json()) as { repositories?: { full_name: string }[] }
    return c.json({ repositorios: (j.repositories ?? []).map((x) => x.full_name) })
  })

  w.delete('/github-app', async (c) => {
    exigeDono(c)
    const ws = c.get('workspace')
    const cred = await credenciais(ws.id)
    const inst = await instalacao(ws.id)
    if (cred && inst)
      await pedeGithub(`/app/installations/${inst.id}`, {
        method: 'DELETE',
        jwt: jwtDoApp(cred.appId, cred.pem),
      }).catch(() => null)
    db.apagaSegredo(ws.id, SEGREDO_GITHUB_APP)
    db.apagaSegredo(ws.id, SEGREDO_GITHUB_INSTALACAO)
    tokens.delete(ws.id)
    erros.delete(ws.id)
    rastro(
      ws.id,
      'github.desconectado',
      'Disconnected GitHub and deleted the credentials',
      c.get('pessoa').id,
    )
    return c.json({ ok: true })
  })

  app.post('/api/github-app/:ws/webhook', async (c) => {
    const ws = c.req.param('ws')
    const ip = o.ipDe?.(c) ?? 'local'
    const espera = limiteWebhook.espera(ip)
    if (espera) return recusaComEspera(c, espera)
    const recusa = (status: 401 | 413, erro: string) => {
      limiteWebhook.falhou(ip)
      const agora = Date.now()
      if (db.workspace(ws) && agora - (recusaEm.get(ws) ?? 0) > 60_000) {
        recusaEm.set(ws, agora)
        if (recusaEm.size > 5000) recusaEm.delete(recusaEm.keys().next().value as Id)
        rastro(ws, 'github.webhook_recusado', 'Refused a GitHub delivery without a valid signature', null)
      }
      return c.json({ erro }, status)
    }
    const declarado = Number(c.req.header('content-length') ?? 0)
    if (declarado > TETO_WEBHOOK) return recusa(413, 'Body too large.')
    const bruto = await c.req.text()
    if (Buffer.byteLength(bruto) > TETO_WEBHOOK) return recusa(413, 'Body too large.')
    const cred = await credenciais(ws)
    if (
      !cred?.webhookSecret ||
      !assinaturaValida(cred.webhookSecret, bruto, c.req.header('x-hub-signature-256'))
    )
      return recusa(401, 'Invalid signature.')
    const entrega = c.req.header('x-github-delivery')
    const agora = Date.now()
    for (const [k, t] of entregas) if (agora - t > 600_000) entregas.delete(k)
    if (entrega) {
      const chave = `${ws}:${entrega}`
      if (entregas.has(chave)) return c.json({ erro: tr(c, 'Duplicate delivery.') }, 409)
      entregas.set(chave, agora)
      if (entregas.size > 5000) entregas.delete(entregas.keys().next().value as string)
    }
    const tipoEvento = c.req.header('x-github-event') ?? ''
    if (tipoEvento && tipoEvento !== 'installation' && tipoEvento !== 'ping' && o.aoEvento) {
      try {
        o.aoEvento(ws, tipoEvento, JSON.parse(bruto))
      } catch {}
    }
    if (tipoEvento === 'installation') {
      let j: { action?: string; installation?: { id?: number; account?: { login?: string } } } = {}
      try {
        j = JSON.parse(bruto)
      } catch {}
      if (j.action === 'deleted') {
        const atual = await instalacao(ws)
        if (atual && j.installation?.id === atual.id) {
          db.apagaSegredo(ws, SEGREDO_GITHUB_INSTALACAO)
          tokens.delete(ws)
          rastro(ws, 'github.instalacao_removida', 'The app was uninstalled on GitHub', null, {
            instalacaoId: j.installation?.id,
          })
        }
      }
    }
    return c.json({ ok: true })
  })

  return { token: tokenDeInstalacao, estado: estadoDe }
}

export function rotas({
  app,
  w,
  cfg,
  db,
  cifra,
  buscaGithub,
  ipDe,
  ligaFerramentasGithub,
  entregaGithub,
}: Contexto) {
  const githubApp = rotasGithubApp({
    app,
    w,
    db,
    cifra,
    publico: cfg.PUBLIC_URL,
    buscaGithub: buscaGithub ?? fetch,
    ipDe,
    erro: ErroPedido,
    aoInstalar: (ws, quem) => ligaFerramentasGithub(ws, quem),
    aoEvento: (ws, tipo, payload) => {
      const e = leEventoGithub(tipo, payload)
      if (e) entregaGithub(ws, e)
    },
  })
  return { githubApp }
}
