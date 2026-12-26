import { timingSafeEqual } from 'node:crypto'
import { resolveTxt } from 'node:dns/promises'
import type { Db } from '@broto/db'
import {
  type Id,
  mayChangeCompanyLogin,
  type OwnCompanyLogin,
  type Person,
  type Workspace,
} from '@broto/types'
import { SAML, ValidateInResponseTo } from '@node-saml/node-saml'
import type { Context, Env, Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'
import { hashPassword, openSession, requestPerson } from '../auth'
import type { Cipher } from '../cipher'
import { Failure } from '../failure'
import type { RouteContext } from '../http/context'
import { tr, trError } from '../http/language'
import { body, RequestError } from '../http/request'
import { companyLoginState, mustConnectAgain, oidcOrigin, providerHost, samlOrigin } from '../loginProvider'
import { createNewPerson } from '../newPerson'
import { discover, domainOf, PendingStore, pkce, random, verifyIdToken } from '../sso'
import { domainWorkspaces, SSO_SECRET, workspacesRequiringCompanyLogin } from '../ssoRoutes'

function addSsoRoutes<E extends Env>({ app, db, cifra, publico, seguro, avisa }: SsoOptions<E>) {
  const pending = new PendingStore()
  const turningOnSaml = new Map<string, { workspaceId: Id; pessoaId: Id; ate: number }>()
  const rollback = (ws: Id) => `${publico}/api/sso/${ws}/volta`

  const accountPage = (ws: Id, result: string) => `${publico}/w/${ws}/ajustes/conta?login=${result}`
  const keepReason = (c: Context, text: string) =>
    setCookie(c, LOGIN_ERROR_COOKIE, text.slice(0, 300), {
      secure: seguro,
      sameSite: 'Lax',
      path: '/',
      maxAge: 60,
    })
  const linkError = (c: Context, ws: Id, text: string) => {
    keepReason(c, text)
    return accountPage(ws, 'failed')
  }
  const screenError = (c: Context, text: string) => {
    keepReason(c, text)
    return `${publico}/entrar?erro=failed`
  }

  const accountOwner = (ws: Workspace, email: string) => {
    const d = domainOf(email.trim().toLowerCase())
    return !!d && db.ssoDomainOwner(d) === ws.id
  }

  const enter = async (
    ws: Workspace,
    who: { email: string; nome: string; grupos: string[]; via: string; origem: string; sujeito: string },
  ): Promise<Person> => {
    const sso = ws.ajustes.sso
    const email = who.email.trim().toLowerCase()
    const enabled = db.ssoPerson(ws.id, who.origem, who.sujeito)
    let person: Person | null = enabled ? db.person(enabled) : null
    let firstTime = false
    const invitation = (to: string) => db.invites(ws.id).find((i) => i.email.toLowerCase() === to)
    if (person && !accountOwner(ws, person.email))
      throw new Failure('the domain of {email} no longer belongs to this workspace', { email: person.email })
    if (!person) {
      const domain = domainOf(email)
      if (!sso.dominios.includes(domain))
        throw new Failure('{email} is not from a domain of this workspace', { email })
      if (db.ssoDomainOwner(domain) !== ws.id)
        throw new Failure('the domain {domain} has not been proven by this workspace yet', { domain: domain })
      const existing = db.personByEmail(email)
      if (existing) {
        const account = db.ssoAccount(ws.id, existing.id)
        if (account && mustConnectAgain(sso, account)) throw new Failure(CONNECT_AGAIN)
        if (!account?.dona) throw new Failure(LIGUE_O_SSO)
        person = {
          id: existing.id,
          email: existing.email,
          nome: existing.nome,
          criadoEm: existing.criadoEm,
        }
        db.enableSso(ws.id, person.id, { origem: who.origem, sujeito: who.sujeito, dona: true })
      } else {
        const departed = db.departed(ws.id, email)
        if (departed && !invitation(email)) throw new Failure(GONE)
        if (!departed && !sso.provisionar)
          throw new Failure('Ask whoever manages the workspace for an invitation.')
        firstTime = !departed
        person = createNewPerson(
          db,
          email,
          who.nome || email.split('@')[0] || email,
          await hashPassword(random(32)),
        )
        db.enableSso(ws.id, person.id, { origem: who.origem, sujeito: who.sujeito, dona: true })
      }
    }
    if (!db.role(ws.id, person.id)) {
      if (firstTime) db.addMember(ws.id, person.id, sso.cargoPadrao)
      else {
        const invite = invitation(person.email)
        if (!invite) throw new Failure(GONE)
        db.acceptInvite(invite.token, person.id)
      }
      db.register({
        workspaceId: ws.id,
        tipo: 'pessoa.entrou',
        atorTipo: 'person',
        atorId: person.id,
        resumo: `${person.nome} joined through ${who.via}`,
        dados: { email: person.email },
      })
    }
    const groups = new Set(who.grupos)
    const m = db.member(ws.id, person.id)
    if (m && groups.size) {
      const roles = new Set(m.cargos)
      const departments = new Set(m.setores)
      for (const g of sso.grupos) {
        if (!groups.has(g.grupo)) continue
        if (g.cargoTimeId) roles.add(g.cargoTimeId)
        if (g.setorId) departments.add(g.setorId)
      }
      db.changeMemberRoles(ws.id, person.id, [...roles])
      db.changeMemberView(ws.id, person.id, { setores: [...departments] })
    }
    avisa(ws.id, { tipo: 'membros' })
    return person
  }

  const enable = (ws: Workspace, personId: Id, who: { email: string; origem: string; sujeito: string }) => {
    const p = db.person(personId)
    if (!p || !db.role(ws.id, p.id)) throw new Failure('You are not in this workspace.')
    if (!accountOwner(ws, p.email)) throw new Failure(DOMAIN_ONLY)
    if (p.email.toLowerCase() !== who.email.trim().toLowerCase())
      throw new Failure('the provider confirmed {providerEmail}, but your account is {accountEmail}', {
        providerEmail: who.email,
        accountEmail: p.email,
      })
    if (!who.origem || !who.sujeito) throw new Failure('the provider did not say who you are')
    db.enableSso(ws.id, p.id, { origem: who.origem, sujeito: who.sujeito, dona: false })
    db.register({
      workspaceId: ws.id,
      tipo: 'pessoa.sso_ligado',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `${p.nome} turned on SSO on the account`,
      dados: { email: p.email },
    })
  }
  const whoEnables = (c: Context, ws: Workspace) => {
    const site = c.req.header('sec-fetch-site')
    if (site && site !== 'same-origin') throw new ErrorEnable(403, 'Ask from the broto screen.')
    const p = requestPerson(c, db)
    if (!p || !db.role(ws.id, p.id))
      throw new ErrorEnable(401, 'Sign in with your password before turning on SSO.')
    if (!accountOwner(ws, p.email)) throw new ErrorEnable(403, DOMAIN_ONLY)
    return p
  }

  const acs = (ws: Id) => `${publico}/api/sso/${ws}/saml/acs`
  const spId = (ws: Id) => `${publico}/api/sso/${ws}/saml/metadata`
  const samls = new Map<Id, { chave: string; saml: SAML }>()
  const samlOf = (ws: Workspace) => {
    const a = ws.ajustes.sso.saml
    const key = `${a.entrada}|${a.emissor}|${a.certificado}`
    const already = samls.get(ws.id)
    if (already?.chave === key) return already.saml
    const saml = new SAML({
      entryPoint: a.entrada,
      issuer: spId(ws.id),
      callbackUrl: acs(ws.id),
      audience: spId(ws.id),
      idpCert: a.certificado,
      ...(a.emissor ? { idpIssuer: a.emissor } : {}),
      wantAssertionsSigned: true,
      wantAuthnResponseSigned: false,
      validateInResponseTo: ValidateInResponseTo.always,
      requestIdExpirationPeriodMs: 10 * 60_000,
      acceptedClockSkewMs: 60_000,
      identifierFormat: 'urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress',
    })
    samls.set(ws.id, { chave: key, saml })
    return saml
  }
  const readySaml = (ws: Workspace | null) =>
    ws?.ajustes.sso.ativo &&
    ws.ajustes.sso.protocolo === 'saml' &&
    ws.ajustes.sso.saml.entrada &&
    ws.ajustes.sso.saml.certificado

  app.get('/api/sso/:ws/saml/metadata', (c) => {
    const ws = db.workspace(c.req.param('ws'))
    if (!ws) return c.text(tr(c, 'Workspace not found.'), 404)
    const saml = new SAML({ issuer: spId(ws.id), callbackUrl: acs(ws.id), idpCert: 'x' })
    c.header('content-type', 'application/samlmetadata+xml')
    return c.body(saml.generateServiceProviderMetadata(null, null))
  })

  const startSaml = async (c: Context, ws: Workspace, personId?: Id) => {
    const t = random(24)
    let relay = `entrar:${t}`
    if (personId) {
      const now = Date.now()
      for (const [k, v] of turningOnSaml) if (v.ate < now) turningOnSaml.delete(k)
      turningOnSaml.set(t, { workspaceId: ws.id, pessoaId: personId, ate: now + 10 * 60_000 })
      relay = `ligar:${t}`
    }
    setCookie(c, cookieSaml(t), t, {
      httpOnly: true,
      secure: seguro,
      ...(seguro ? { sameSite: 'None' as const } : {}),
      path: `/api/sso/${ws.id}/saml`,
      maxAge: 600,
    })
    return samlOf(ws).getAuthorizeUrlAsync(relay, undefined, {})
  }

  app.get('/api/sso/:ws/saml/start', async (c) => {
    const ws = db.workspace(c.req.param('ws'))
    if (!ws || !readySaml(ws)) return c.redirect(screenError(c, tr(c, 'SSO through SAML is not turned on.')))
    try {
      return c.redirect(await startSaml(c, ws))
    } catch (e) {
      return c.redirect(
        screenError(c, tr(c, 'Could not reach the provider: {reason}', { reason: e as Error })),
      )
    }
  })

  app.post('/api/sso/:ws/saml/acs', async (c) => {
    const ws = db.workspace(c.req.param('ws'))
    if (!ws || !readySaml(ws)) return c.redirect(screenError(c, tr(c, 'SSO through SAML is not turned on.')))
    let linking = false
    try {
      const form = await c.req.parseBody()
      const relay = typeof form.RelayState === 'string' ? form.RelayState : ''
      const [type = '', t = ''] = relay.split(':')
      linking = type === 'ligar'
      const response = typeof form.SAMLResponse === 'string' ? form.SAMLResponse : ''
      if (!response) throw new Failure('the provider did not send the response')
      const { profile } = await samlOf(ws).validatePostResponseAsync({ SAMLResponse: response })
      if (!profile) throw new Failure('response without a user')
      const attr = (profile.attributes ?? {}) as Record<string, unknown>
      const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : v ? [String(v)] : [])
      const um = (...names: string[]) => names.map((n) => list(attr[n] ?? profile[n])[0]).find(Boolean) ?? ''
      const email =
        um('email', 'mail', 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress') ||
        (profile.nameID?.includes('@') ? profile.nameID : '')
      const name = um('displayName', 'name', 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name')
      const groups = [
        ...list(attr.groups),
        ...list(attr.memberOf),
        ...list(attr['http://schemas.microsoft.com/ws/2008/06/identity/claims/groups']),
        ...list(attr['http://schemas.microsoft.com/ws/2008/06/identity/claims/role']),
      ]
      const origin = samlOrigin(ws.ajustes.sso.saml.entrada, ws.ajustes.sso.saml.certificado)
      const subject = profile.nameID ?? ''
      const stuck = t ? (getCookie(c, cookieSaml(t)) ?? '') : ''
      if (t) deleteCookie(c, cookieSaml(t), { path: `/api/sso/${ws.id}/saml` })
      if (!stuck || !equal(stuck, t) || (type !== 'entrar' && type !== 'ligar'))
        throw new Failure('the sign-in did not start in this browser. Start again from the sign-in screen')
      if (type === 'ligar') {
        const l = turningOnSaml.get(t)
        turningOnSaml.delete(t)
        if (!l || l.ate < Date.now() || l.workspaceId !== ws.id)
          throw new Failure('the request to connect expired')
        enable(ws, l.pessoaId, { email, origem: origin, sujeito: subject })
        return c.redirect(accountPage(ws.id, 'connected'))
      }
      const person = await enter(ws, {
        email,
        nome: name,
        grupos: groups,
        via: 'SSO (SAML)',
        origem: origin,
        sujeito: subject,
      })
      openSession(c, db, person, seguro)
      return c.redirect(`${publico}/w/${ws.id}`)
    } catch (e) {
      const text =
        e instanceof Failure
          ? tr(c, 'Could not sign in: {reason}', { reason: e })
          : tr(c, 'Could not sign in: the provider’s answer was not accepted.')
      return c.redirect(linking ? linkError(c, ws.id, text) : screenError(c, text))
    }
  })

  app.get('/api/sso/discover', (c) => {
    const email = c.req.query('email') ?? ''
    const requiring = new Set(workspacesRequiringCompanyLogin(db, email).map((w) => w.id))
    return c.json(
      domainWorkspaces(db, email).map((w) => ({ id: w.id, nome: w.nome, exigir: requiring.has(w.id) })),
    )
  })

  const startOidc = async (c: Context, ws: Workspace, personId?: Id) => {
    const sso = ws.ajustes.sso
    const d = await discover(sso.emissor)
    const { verificador, desafio } = await pkce()
    const nonce = random(16)
    const state = pending.save({
      workspaceId: ws.id,
      verificador,
      nonce,
      ...(personId ? { pessoaId: personId } : {}),
    })
    setCookie(c, cookieSso(state), state, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: seguro,
      path: '/api/sso',
      maxAge: 600,
    })
    const u = new URL(d.authorization_endpoint)
    u.search = new URLSearchParams({
      response_type: 'code',
      client_id: sso.clienteId,
      redirect_uri: rollback(ws.id),
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: desafio,
      code_challenge_method: 'S256',
      ...(c.req.query('email') ? { login_hint: String(c.req.query('email')) } : {}),
    }).toString()
    return u.toString()
  }
  const readyOidc = (ws: Workspace | null) =>
    !!ws?.ajustes.sso.ativo && !!ws.ajustes.sso.emissor && !!ws.ajustes.sso.clienteId

  app.get('/api/sso/:ws/start', async (c) => {
    const ws = db.workspace(c.req.param('ws'))
    if (ws && ws.ajustes.sso.protocolo === 'saml') return c.redirect(`${publico}/api/sso/${ws.id}/saml/start`)
    if (!ws || !readyOidc(ws)) return c.redirect(screenError(c, tr(c, 'SSO is not turned on.')))
    try {
      return c.redirect(await startOidc(c, ws))
    } catch (e) {
      return c.redirect(
        screenError(c, tr(c, 'Could not reach the provider: {reason}', { reason: e as Error })),
      )
    }
  })

  app.get('/api/sso/:ws/link', (c) => {
    const ws = db.workspace(c.req.param('ws'))
    const person = ws && requestPerson(c, db)
    if (!ws || !person || !db.role(ws.id, person.id))
      return c.json({ erro: tr(c, 'Sign in with your password before turning on SSO.') }, 401)
    const sso = ws.ajustes.sso
    const ready = sso.protocolo === 'saml' ? readySaml(ws) : readyOidc(ws)
    if (!ready || !accountOwner(ws, person.email)) return c.json<OwnCompanyLogin>({ available: false })
    return c.json<OwnCompanyLogin>({
      available: true,
      state: companyLoginState(sso, db.ssoAccount(ws.id, person.id)),
      required: sso.exigir,
      provider: providerHost(sso),
    })
  })

  app.post('/api/sso/:ws/link', async (c) => {
    const ws = db.workspace(c.req.param('ws'))
    if (!ws) return c.json({ erro: tr(c, 'Workspace not found.') }, 404)
    const saml = ws.ajustes.sso.protocolo === 'saml'
    if (saml ? !readySaml(ws) : !readyOidc(ws)) return c.json({ erro: tr(c, 'SSO is not turned on.') }, 400)
    try {
      const p = whoEnables(c, ws)
      return c.json({ url: saml ? await startSaml(c, ws, p.id) : await startOidc(c, ws, p.id) })
    } catch (e) {
      if (e instanceof ErrorEnable) return c.json({ erro: trError(c, e) }, e.status)
      return c.json({ erro: tr(c, 'Could not reach the provider: {reason}', { reason: e as Error }) }, 502)
    }
  })

  app.get('/api/sso/:ws/callback', async (c) => {
    const state = c.req.query('state') ?? ''
    const stuck = getCookie(c, cookieSso(c.req.query('state') ?? '')) ?? ''
    if (!state || !stuck || !equal(stuck, state))
      return c.redirect(screenError(c, tr(c, 'The sign-in expired. Try again.')))
    deleteCookie(c, cookieSso(c.req.query('state') ?? ''), { path: '/api/sso' })
    const p = pending.get(state)
    if (!p || p.workspaceId !== c.req.param('ws'))
      return c.redirect(screenError(c, tr(c, 'The sign-in expired. Try again.')))
    const failed = (text: string) =>
      c.redirect(p.pessoaId ? linkError(c, p.workspaceId, text) : screenError(c, text))
    if (c.req.query('error')) return failed(tr(c, 'The provider refused the sign-in.'))
    const ws = db.workspace(p.workspaceId)
    const sso = ws?.ajustes.sso
    if (!ws || !sso?.ativo) return failed(tr(c, 'SSO is not turned on.'))
    try {
      const d = await discover(sso.emissor)
      const encrypted = db.secret(ws.id, SSO_SECRET)
      const secret = encrypted ? await cifra.decifra(encrypted) : ''
      const r = await fetch(d.token_endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: c.req.query('code') ?? '',
          redirect_uri: rollback(ws.id),
          client_id: sso.clienteId,
          code_verifier: p.verificador,
          ...(secret ? { client_secret: secret } : {}),
        }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!r.ok)
        throw new Failure('the provider answered {status} when exchanging the code', { status: r.status })
      const { id_token } = (await r.json()) as { id_token?: string }
      if (!id_token) throw new Failure('the provider did not send the id_token')
      const who = await verifyIdToken(id_token, {
        descoberta: d,
        clienteId: sso.clienteId,
        nonce: p.nonce,
      })
      const origin = oidcOrigin(sso.emissor, sso.clienteId, who.iss)
      if (p.pessoaId) {
        enable(ws, p.pessoaId, { email: who.email ?? '', origem: origin, sujeito: who.sub ?? '' })
        return c.redirect(accountPage(ws.id, 'connected'))
      }
      const person = await enter(ws, {
        email: who.email ?? '',
        nome: who.name || who.preferred_username || '',
        grupos: [...(who.groups ?? []), ...(who.roles ?? [])],
        via: 'SSO',
        origem: origin,
        sujeito: who.sub ?? '',
      })
      openSession(c, db, person, seguro)
      return c.redirect(`${publico}/w/${ws.id}`)
    } catch (e) {
      return failed(tr(c, 'Could not sign in: {reason}', { reason: e as Error }))
    }
  })
}

interface SsoOptions<E extends Env> {
  app: Hono<E>
  db: Db
  cifra: Cipher
  publico: string
  seguro: boolean
  avisa: (ws: Id, a: { tipo: 'membros' }) => void
}

const cookieSso = (state: string) => `broto_sso_${state.slice(0, 10)}`
const cookieSaml = (t: string) => `broto_saml_${t.slice(0, 10)}`

const LOGIN_ERROR_COOKIE = 'broto_link_error'

const LIGUE_O_SSO =
  'That account already exists in broto. Sign in with your password and turn on SSO in the account settings.'

const CONNECT_AGAIN =
  'The company login provider changed. Sign in with your password, or create one with “Forgot my password”, and connect the company login again.'

const GONE = 'You are no longer on this team. Ask whoever manages it for a new invitation.'

const equal = (a: string, b: string) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

const DOMAIN_ONLY = 'Only the workspace that proved your email domain can turn on SSO for your account.'

class ErrorEnable extends Failure {
  constructor(
    readonly status: 401 | 403,
    key: string,
  ) {
    super(key)
  }
}

export function ssoRoutes({ w, cfg, db, cifra, relogios, txt, exige, app, seguro, avisa }: RouteContext) {
  addSsoRoutes({ app, db, cifra, publico: cfg.PUBLIC_URL, seguro, avisa: (ws, a) => avisa(ws, a) })

  w.get('/sso', (c) => {
    exige(c, 'workspace.ajustes')
    const ws = c.get('workspace')
    return c.json({
      segredoGuardado: Boolean(db.secret(ws.id, SSO_SECRET)),
      volta: `${cfg.PUBLIC_URL}/api/sso/${ws.id}/volta`,
      entrar: `${cfg.PUBLIC_URL}/api/sso/${ws.id}/start`,
    })
  })

  const requireLoginManager: typeof exige = (c, action) => {
    exige(c, action)
    if (!mayChangeCompanyLogin(c.get('cargo')))
      throw new RequestError(403, 'Only an owner or an admin can change the company login connection.')
  }

  const domainRecord = (domain: string) => `_broto-chat.${domain}`
  const domainValue = (token: string) => `broto-chat-verificacao=${token}`
  const txtQuery = txt ?? ((name: string) => resolveTxt(name))
  const ssoDomains = (ws: Workspace) =>
    ws.ajustes.sso.dominios.map((domain) => {
      const x = db.ssoDomain(ws.id, domain, () => random(16))
      return {
        dominio: x.dominio,
        registro: domainRecord(x.dominio),
        valor: domainValue(x.token),
        provado: x.provado,
      }
    })

  const miss = new Map<string, number>()
  const recheckSsoDomains = async () => {
    for (const x of db.provenDomainsSso()) {
      const key = `${x.workspaceId}:${x.dominio}`
      let records: string[][] | null = null
      try {
        records = await txtQuery(domainRecord(x.dominio))
      } catch (e) {
        const code = (e as { code?: string }).code
        if (code === 'ENOTFOUND' || code === 'ENODATA') records = []
      }
      if (!records) continue
      if (records.some((parts) => parts.join('') === domainValue(x.token))) {
        miss.delete(key)
        continue
      }
      const n = (miss.get(key) ?? 0) + 1
      if (n < 2) {
        miss.set(key, n)
        continue
      }
      miss.delete(key)
      db.dropSsoDomainProof(x.workspaceId, x.dominio)
      db.register({
        workspaceId: x.workspaceId,
        tipo: 'sso.dominio',
        atorTipo: 'system',
        atorId: null,
        resumo: `The TXT record of ${x.dominio} is gone: the domain no longer counts for SSO`,
        dados: { dominio: x.dominio },
      })
    }
  }
  relogios.aCada(() => void recheckSsoDomains(), 6 * 60 * 60_000)

  w.get('/sso/domains', (c) => {
    exige(c, 'workspace.ajustes')
    return c.json(ssoDomains(c.get('workspace')))
  })

  w.post('/sso/domains/verify', async (c) => {
    requireLoginManager(c, 'workspace.ajustes')
    const ws = c.get('workspace')
    const b = await body(c, z.object({ dominio: z.string().trim().toLowerCase().max(253) }))
    const x = ssoDomains(ws).find((y) => y.dominio === b.dominio)
    if (!x) throw new RequestError(404, "That domain is not in this workspace's SSO.")
    if (x.provado) return c.json(x)
    let records: string[][] = []
    try {
      records = await txtQuery(x.registro)
    } catch {}
    if (!records.some((parts) => parts.join('') === x.valor))
      throw new RequestError(
        400,
        'Could not find the TXT record {record} with {value}. DNS can take a few minutes.',
        { record: x.registro, value: x.valor },
      )
    if (!db.ssoDomainProof(ws.id, x.dominio))
      throw new RequestError(409, 'Another workspace has already proven that domain.')
    db.register({
      workspaceId: ws.id,
      tipo: 'sso.dominio',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Proved the domain ${x.dominio} for SSO`,
      dados: { dominio: x.dominio },
    })
    return c.json({ ...x, provado: true })
  })

  w.put('/sso/secret', async (c) => {
    requireLoginManager(c, 'workspace.ajustes')
    const ws = c.get('workspace')
    const b = await body(c, z.object({ valor: z.string().max(2000) }))
    if (b.valor) db.saveSecret(ws.id, SSO_SECRET, await cifra.cifra(b.valor))
    else db.deleteSecret(ws.id, SSO_SECRET)
    db.register({
      workspaceId: ws.id,
      tipo: 'sso.segredo',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: b.valor ? 'Saved the SSO secret' : 'Deleted the SSO secret',
      dados: {},
    })
    return c.json({ segredoGuardado: Boolean(b.valor) })
  })

  w.post('/sso/test', async (c) => {
    exige(c, 'workspace.ajustes')
    const b = await body(c, z.object({ emissor: z.url() }))
    try {
      const d = await discover(b.emissor)
      return c.json({ ok: true, emissor: d.issuer, autorizacao: d.authorization_endpoint })
    } catch (e) {
      return c.json({ ok: false, erro: trError(c, e) })
    }
  })

  return { reverificaDominiosSso: recheckSsoDomains }
}
