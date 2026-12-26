import type { Db } from '@broto/db'
import type { Id } from '@broto/types'
import { leEventoGithub } from '@broto/types'
import type { Context } from 'hono'
import type { Cipher } from '../cipher'
import {
  API,
  APP_GITHUB_SECRET,
  type AppGithubState,
  appJwt,
  type Credentials,
  GITHUB_EVENTS,
  GITHUB_PERMISSIONS,
  HEADERS_API,
  INSTALLATION_GITHUB_SECRET,
  type Installation,
  publicUrlValidate,
  States,
  signatureValidate,
} from '../githubApp'
import type { Roteador, RouteContext } from '../http/context'
import { tr } from '../http/language'
import { RequestError, type Vars } from '../http/request'
import { Limitador, rejectWithWait } from '../limit'
import { random } from '../sso'

const WEBHOOK_CEILING = 1_000_000

type Routes = Roteador

interface AppGithubOptions {
  app: Routes
  w: Routes
  db: Db
  cifra: Cipher
  publico: string
  buscaGithub: typeof fetch
  ipDe?: (c: Context) => string
  erro: new (status: 400 | 401 | 403 | 404 | 409 | 502, message: string) => Error
  aoInstalar?: (ws: Id, who: Id) => void
  aoEvento?: (ws: Id, type: string, payload: unknown) => void
}

function appGithubRoutes(o: AppGithubOptions) {
  const { app, w, db, cifra, publico, erro: HttpError } = o
  const gh = o.buscaGithub
  const base = publico.replace(/\/$/, '')
  const pending = new States()
  const errors = new Map<Id, string>()
  const tokens = new Map<Id, { token: string; ate: number }>()
  const webhookLimit = new Limitador(20, 60_000)
  const rejectIn = new Map<Id, number>()
  const deliveries = new Map<string, number>()

  type Ctx = Context<{ Variables: Vars }>

  const requireOwner = (c: Ctx) => {
    if (c.get('cargo') !== 'owner') throw new HttpError(403, "Only this server's owner can connect GitHub.")
  }
  const requirePublicUrl = () => {
    if (!publicUrlValidate(publico))
      throw new HttpError(
        400,
        'GitHub needs to call this server: set PUBLIC_URL to a public https address. Meanwhile, use the gh on your machine through the Claude Code bridge.',
      )
  }
  const trace = (ws: Id, type: string, summary: string, who: Id | null, data: Record<string, unknown> = {}) =>
    db.register({
      workspaceId: ws,
      tipo: type,
      atorTipo: who ? 'person' : 'system',
      atorId: who,
      resumo: summary,
      dados: data,
    })

  const credentials = async (ws: Id): Promise<Credentials | null> => {
    const v = db.secret(ws, APP_GITHUB_SECRET)
    return v ? (JSON.parse(await cifra.decifra(v)) as Credentials) : null
  }
  const installation = async (ws: Id): Promise<Installation | null> => {
    const v = db.secret(ws, INSTALLATION_GITHUB_SECRET)
    return v ? (JSON.parse(await cifra.decifra(v)) as Installation) : null
  }

  const requestGithub = async (path: string, init: RequestInit & { jwt?: string; token?: string }) => {
    const { jwt, token, ...resto } = init
    const r = await gh(`${API}${path}`, {
      ...resto,
      headers: {
        ...HEADERS_API,
        ...(jwt ? { authorization: `Bearer ${jwt}` } : token ? { authorization: `Bearer ${token}` } : {}),
        ...(resto.headers as Record<string, string> | undefined),
      },
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null)
    if (!r) throw new HttpError(502, 'Could not reach GitHub right now. Try again in a moment.')
    return r
  }

  const issuances = new Map<Id, Promise<string>>()
  const installationToken = (ws: Id): Promise<string> => {
    const at = tokens.get(ws)
    if (at && at.ate - Date.now() > 15 * 60_000) return Promise.resolve(at.token)
    const running = issuances.get(ws)
    if (running) return running
    const fresh = issueToken(ws).finally(() => issuances.delete(ws))
    issuances.set(ws, fresh)
    return fresh
  }
  const issueToken = async (ws: Id): Promise<string> => {
    const credential = await credentials(ws)
    const inst = await installation(ws)
    if (!credential || !inst) throw new HttpError(409, 'GitHub is not connected to this workspace yet.')
    const r = await requestGithub(`/app/installations/${inst.id}/access_tokens`, {
      method: 'POST',
      jwt: appJwt(credential.appId, credential.pem),
    })
    if (!r.ok) {
      errors.set(ws, 'GitHub refused to issue the token. Check that the app is still installed.')
      throw new HttpError(502, 'GitHub refused to issue the installation token.')
    }
    const j = (await r.json()) as { token?: string; expires_at?: string }
    if (!j.token) throw new HttpError(502, 'GitHub answered without a token.')
    errors.delete(ws)
    tokens.set(ws, {
      token: j.token,
      ate: j.expires_at ? Date.parse(j.expires_at) : Date.now() + 55 * 60_000,
    })
    trace(ws, 'github.token_emitido', 'Issued a GitHub installation token', null, {
      instalacaoId: inst.id,
    })
    return j.token
  }

  const stateOf = async (ws: Id, t: (text: string) => string = (x) => x): Promise<AppGithubState> => {
    const credential = await credentials(ws)
    const inst = await installation(ws)
    const publicOk = publicUrlValidate(publico)
    const currentError = errors.get(ws) ? t(errors.get(ws) as string) : null
    return {
      estado: currentError ? 'erro' : inst ? 'instalado' : credential ? 'criado' : 'nao_criado',
      podeConectar: publicOk,
      motivo: publicOk
        ? null
        : t('GitHub needs to call this server: set PUBLIC_URL to a public https address.'),
      app: credential ? { id: credential.appId, slug: credential.slug } : null,
      instalacao: inst,
      erro: currentError,
    }
  }

  const rollback = (ws: Id, ok: boolean, text: string) =>
    `${base}/w/${ws}/settings/apps/github?github=${ok ? 'ok' : 'erro'}&mensagem=${encodeURIComponent(text)}`

  w.get('/github-app', async (c) => c.json(await stateOf(c.get('workspace').id, (x) => tr(c, x))))

  w.post('/github-app/manifest', async (c) => {
    requireOwner(c)
    requirePublicUrl()
    const ws = c.get('workspace')
    if (await credentials(ws.id))
      throw new HttpError(409, 'The app was already created. Disconnect before creating another.')
    const body = (await c.req.json().catch(() => ({}))) as { organizacao?: string }
    const org = body.organizacao?.trim()
    if (org && !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(org))
      throw new HttpError(400, 'The organization name does not look right.')
    const who = c.get('pessoa').id
    const state = pending.save({ pessoaId: who, workspaceId: ws.id, tipo: 'manifest' })
    const manifest = {
      name: `broto-${random(4)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, 'x')}`.slice(0, 34),
      url: base,
      redirect_url: `${base}/api/w/${ws.id}/github-app/callback`,
      setup_url: `${base}/api/w/${ws.id}/github-app/installed`,
      hook_attributes: { url: `${base}/api/github-app/${ws.id}/webhook`, active: true },
      public: false,
      default_permissions: GITHUB_PERMISSIONS,
      default_events: [...GITHUB_EVENTS],
    }
    trace(ws.id, 'github.manifest_criado', 'Started connecting GitHub (manifest built)', who)
    return c.json({
      acao: org
        ? `https://github.com/organizations/${org}/settings/apps/new?state=${state}`
        : `https://github.com/settings/apps/new?state=${state}`,
      manifest,
    })
  })

  w.get('/github-app/callback', async (c) => {
    requireOwner(c)
    const ws = c.get('workspace')
    const who = c.get('pessoa').id
    const code = c.req.query('code') ?? ''
    const p = pending.get(c.req.query('state') ?? '')
    if (!p || p.tipo !== 'manifest' || p.pessoaId !== who || p.workspaceId !== ws.id || !code) {
      trace(ws.id, 'github.state_recusado', 'Refused a GitHub return with an invalid state', who, {
        etapa: 'callback',
      })
      return c.redirect(
        rollback(ws.id, false, tr(c, 'That GitHub return is no longer valid. Start again.')),
        302,
      )
    }
    const r = await requestGithub(`/app-manifests/${encodeURIComponent(code)}/conversions`, {
      method: 'POST',
    })
    if (!r.ok) {
      trace(ws.id, 'github.app_falhou', 'GitHub refused the manifest code', who, { status: r.status })
      return c.redirect(rollback(ws.id, false, tr(c, 'GitHub refused the code. Start again.')), 302)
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
      return c.redirect(rollback(ws.id, false, tr(c, 'GitHub answered incompletely.')), 302)
    const credential: Credentials = {
      appId: j.id,
      slug: j.slug,
      clientId: j.client_id ?? '',
      clientSecret: j.client_secret ?? '',
      pem: j.pem,
      webhookSecret: j.webhook_secret ?? '',
    }
    db.saveSecret(ws.id, APP_GITHUB_SECRET, await cifra.cifra(JSON.stringify(credential)))
    errors.delete(ws.id)
    trace(ws.id, 'github.app_criado', `Created the app ${credential.slug} on GitHub`, who, {
      appId: credential.appId,
      slug: credential.slug,
    })
    return c.redirect(
      rollback(ws.id, true, tr(c, 'App created. It still needs to be installed on the repositories.')),
      302,
    )
  })

  w.post('/github-app/install', async (c) => {
    requireOwner(c)
    requirePublicUrl()
    const ws = c.get('workspace')
    const credential = await credentials(ws.id)
    if (!credential) throw new HttpError(409, 'Create the app before installing.')
    const state = pending.save({ pessoaId: c.get('pessoa').id, workspaceId: ws.id, tipo: 'instalar' })
    return c.json({ acao: `https://github.com/apps/${credential.slug}/installations/new?state=${state}` })
  })

  w.get('/github-app/installed', async (c) => {
    requireOwner(c)
    const ws = c.get('workspace')
    const who = c.get('pessoa').id
    const p = pending.get(c.req.query('state') ?? '')
    const id = Number(c.req.query('installation_id'))
    if (
      !p ||
      p.tipo !== 'instalar' ||
      p.pessoaId !== who ||
      p.workspaceId !== ws.id ||
      !Number.isInteger(id) ||
      id <= 0
    ) {
      trace(ws.id, 'github.state_recusado', 'Refused a GitHub return with an invalid state', who, {
        etapa: 'instalacao',
      })
      return c.redirect(
        rollback(ws.id, false, tr(c, 'That GitHub return is no longer valid. Start again.')),
        302,
      )
    }
    const credential = await credentials(ws.id)
    if (!credential)
      return c.redirect(rollback(ws.id, false, tr(c, 'Create the app before installing.')), 302)
    const r = await requestGithub(`/app/installations/${id}`, {
      jwt: appJwt(credential.appId, credential.pem),
    })
    if (!r.ok)
      return c.redirect(rollback(ws.id, false, tr(c, 'GitHub did not confirm the installation.')), 302)
    const j = (await r.json()) as { app_id?: number; account?: { login?: string } }
    if (j.app_id !== credential.appId) {
      trace(ws.id, 'github.state_recusado', 'Refused an installation that does not belong to the app', who, {
        etapa: 'instalacao',
      })
      return c.redirect(
        rollback(ws.id, false, tr(c, "That installation does not belong to the server's app.")),
        302,
      )
    }
    const account = j.account?.login ?? ''
    db.saveSecret(
      ws.id,
      INSTALLATION_GITHUB_SECRET,
      await cifra.cifra(JSON.stringify({ id, conta: account })),
    )
    tokens.delete(ws.id)
    errors.delete(ws.id)
    trace(ws.id, 'github.instalado', `Installed the app on ${account || 'an account'}`, who, {
      instalacaoId: id,
      conta: account,
    })
    o.aoInstalar?.(ws.id, who)
    return c.redirect(rollback(ws.id, true, tr(c, 'GitHub connected.')), 302)
  })

  w.post('/github-app/test', async (c) => {
    requireOwner(c)
    const ws = c.get('workspace')
    const token = await installationToken(ws.id)
    const r = await requestGithub('/installation/repositories?per_page=100', { token })
    if (!r.ok) throw new HttpError(502, 'GitHub did not list the repositories.')
    const j = (await r.json()) as { repositories?: { full_name: string }[] }
    return c.json({ repositorios: (j.repositories ?? []).map((x) => x.full_name) })
  })

  w.delete('/github-app', async (c) => {
    requireOwner(c)
    const ws = c.get('workspace')
    const credential = await credentials(ws.id)
    const inst = await installation(ws.id)
    if (credential && inst)
      await requestGithub(`/app/installations/${inst.id}`, {
        method: 'DELETE',
        jwt: appJwt(credential.appId, credential.pem),
      }).catch(() => null)
    db.deleteSecret(ws.id, APP_GITHUB_SECRET)
    db.deleteSecret(ws.id, INSTALLATION_GITHUB_SECRET)
    tokens.delete(ws.id)
    errors.delete(ws.id)
    trace(ws.id, 'github.desconectado', 'Disconnected GitHub and deleted the credentials', c.get('pessoa').id)
    return c.json({ ok: true })
  })

  app.post('/api/github-app/:ws/webhook', async (c) => {
    const ws = c.req.param('ws')
    const ip = o.ipDe?.(c) ?? 'local'
    const wait = webhookLimit.wait(ip)
    if (wait) return rejectWithWait(c, wait)
    const reject = (status: 401 | 413, error: string) => {
      webhookLimit.failed(ip)
      const now = Date.now()
      if (db.workspace(ws) && now - (rejectIn.get(ws) ?? 0) > 60_000) {
        rejectIn.set(ws, now)
        if (rejectIn.size > 5000) rejectIn.delete(rejectIn.keys().next().value as Id)
        trace(ws, 'github.webhook_recusado', 'Refused a GitHub delivery without a valid signature', null)
      }
      return c.json({ erro: error }, status)
    }
    const declarado = Number(c.req.header('content-length') ?? 0)
    if (declarado > WEBHOOK_CEILING) return reject(413, 'Body too large.')
    const raw = await c.req.text()
    if (Buffer.byteLength(raw) > WEBHOOK_CEILING) return reject(413, 'Body too large.')
    const credential = await credentials(ws)
    if (
      !credential?.webhookSecret ||
      !signatureValidate(credential.webhookSecret, raw, c.req.header('x-hub-signature-256'))
    )
      return reject(401, 'Invalid signature.')
    const delivery = c.req.header('x-github-delivery')
    const now = Date.now()
    for (const [k, t] of deliveries) if (now - t > 600_000) deliveries.delete(k)
    if (delivery) {
      const key = `${ws}:${delivery}`
      if (deliveries.has(key)) return c.json({ erro: tr(c, 'Duplicate delivery.') }, 409)
      deliveries.set(key, now)
      if (deliveries.size > 5000) deliveries.delete(deliveries.keys().next().value as string)
    }
    const eventType = c.req.header('x-github-event') ?? ''
    if (eventType && eventType !== 'installation' && eventType !== 'ping' && o.aoEvento) {
      try {
        o.aoEvento(ws, eventType, JSON.parse(raw))
      } catch {}
    }
    if (eventType === 'installation') {
      let j: { action?: string; installation?: { id?: number; account?: { login?: string } } } = {}
      try {
        j = JSON.parse(raw)
      } catch {}
      if (j.action === 'deleted') {
        const current = await installation(ws)
        if (current && j.installation?.id === current.id) {
          db.deleteSecret(ws, INSTALLATION_GITHUB_SECRET)
          tokens.delete(ws)
          trace(ws, 'github.instalacao_removida', 'The app was uninstalled on GitHub', null, {
            instalacaoId: j.installation?.id,
          })
        }
      }
    }
    return c.json({ ok: true })
  })

  return { token: installationToken, estado: stateOf }
}

export function githubRoutes({
  app,
  w,
  cfg,
  db,
  cifra,
  buscaGithub,
  ipDe,
  ligaFerramentasGithub,
  entregaGithub,
}: RouteContext) {
  const githubApp = appGithubRoutes({
    app,
    w,
    db,
    cifra,
    publico: cfg.PUBLIC_URL,
    buscaGithub: buscaGithub ?? fetch,
    ipDe,
    erro: RequestError,
    aoInstalar: (ws, who) => ligaFerramentasGithub(ws, who),
    aoEvento: (ws, type, payload) => {
      const e = leEventoGithub(type, payload)
      if (e) entregaGithub(ws, e)
    },
  })
  return { githubApp }
}
