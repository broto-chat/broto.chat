import { openRegistration } from '@broto/config'
import {
  inLanguage,
  type Person,
  type Provider,
  READY_SKILLS,
  type Workspace,
  type WorkspaceLanguage,
} from '@broto/types'
import type { Context } from 'hono'
import { z } from 'zod'
import {
  browserName,
  checkPassword,
  closeSession,
  hashOfToken,
  hashPassword,
  linkTotp,
  newPersonalToken,
  newTotpSecret,
  openAppSession,
  openSession,
  requestPerson,
  sessionHash,
  totpStep,
} from '../auth'
import type { Fields } from '../failure'
import type { RouteContext } from '../http/context'
import { requestLanguage, tr, translateInLanguage } from '../http/language'
import { body, RequestError, requireJson } from '../http/request'
import { name } from '../http/schemas'
import { rejectWithWait } from '../limit'
import {
  LOCAL_SIGN_IN_DURATION_MS,
  localSignInEnabled,
  ownComputerRequest,
  TICKET_VALIDITY_MS,
  Tickets,
} from '../localInput'
import { PAIRING_VALIDITY_MS, PairingTickets, PHONE_SESSION_DURATION_MS, pairingAddress } from '../pairing'
import { urlInsegura } from '../safeUrl'
import { domainWorkspaces } from '../ssoRoutes'
import { switchTeamLanguage } from '../teamLanguageSwitch'

export function accountRoutes({
  app,
  cfg,
  db,
  cifra,
  motor,
  eu,
  seguro,
  ipDe,
  doApp,
  porIp,
  porConta,
  porVerPareamento,
  totp,
  pedidosDeSenha,
}: RouteContext) {
  const seed = async (w: Workspace, p: Person, language: WorkspaceLanguage) => {
    const t = (text: string, fields?: Fields) => translateInLanguage(language, text, fields)
    db.createConversation(w.id, 'channel', 'geral', [{ tipo: 'person', id: p.id }], {
      descricao: t('Everyone on the team'),
    })
    let provider: Provider = 'demo'
    let model = 'demo'
    if (cfg.ANTHROPIC_API_KEY) {
      provider = 'anthropic'
      model = 'claude-sonnet-5-5'
    } else {
      const tags = await fetch(`${cfg.OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(600) })
        .then((r) => (r.ok ? (r.json() as Promise<{ models?: { name: string }[] }>) : null))
        .catch(() => null)
      const first = tags?.models?.[0]?.name
      if (first) {
        provider = 'ollama'
        model = first
      }
    }
    const seiva = db.createAgent(w.id, {
      nome: 'Seiva',
      funcao: t('Right hand'),
      cor: 'ouro',
      instrucoes: t(
        'Help with whatever is needed. When a request belongs to another area, call the right colleague.',
      ),
      provedor: provider,
      modelo: model,
      responsavelId: p.id,
    })
    db.updateWorkspace(w.id, { ajustes: { principalId: seiva.id } })
    const skills = inLanguage(language, () => READY_SKILLS.slice(0, 3).map((h) => ({ ...h })))
    for (const h of skills) db.createSkill({ workspaceId: w.id, ...h })
    const dm = motor.direct(w.id, p.id, seiva)
    db.createMessage({
      conversaId: dm.id,
      autorTipo: 'agent',
      autorId: seiva.id,
      texto: t(
        provider === 'demo'
          ? "Hi, {name}! I'm Seiva. I can write documents, organize tasks, schedule follow-ups and call other agents. I'm in demo mode: connect an AI provider in Settings › Providers so I can really think."
          : "Hi, {name}! I'm Seiva. I can write documents, organize tasks, schedule follow-ups and call other agents. Where do we start?",
        { name: p.nome.split(' ')[0] ?? p.nome },
      ),
    })
  }

  app.post('/api/account/signup', async (c) => {
    const b = await body(
      c,
      z.object({
        nome: name,
        email: z.email(),
        senha: z.string().min(8, 'the password needs at least 8 characters').max(200),
        workspace: z.string().trim().min(1).max(80).optional(),
        convite: z.string().optional(),
      }),
    )
    const invite = b.convite ? db.inviteByToken(b.convite) : null
    if (b.convite && !invite)
      throw new RequestError(404, 'This invitation has already been used or was canceled.')
    if (!invite && db.countPeople() > 0 && !openRegistration(cfg))
      throw new RequestError(403, 'This server only accepts new accounts by invitation.')
    if (db.personByEmail(b.email)) throw new RequestError(409, 'An account with that email already exists.')
    const p = db.createPerson(b.email, b.nome, await hashPassword(b.senha))
    if (invite) {
      db.acceptInvite(invite.token, p.id)
      db.register({
        workspaceId: invite.workspaceId,
        tipo: 'pessoa.entrou',
        atorTipo: 'person',
        atorId: p.id,
        resumo: `${p.nome} joined the workspace`,
        dados: { conviteId: invite.id },
      })
      openSession(c, db, p, seguro)
      return c.json({ pessoa: p, workspaces: db.workspacesOf(p.id) }, 201)
    }
    const w = db.createWorkspace(b.workspace ?? `Time de ${b.nome.split(' ')[0]}`, p.id)
    const language = requestLanguage(c)
    if (c.req.header('accept-language')) Object.assign(p, db.updatePerson(p.id, { idioma: language }))
    await seed(w, p, language)
    db.register({
      workspaceId: w.id,
      tipo: 'workspace.criado',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `Created the workspace ${w.nome}`,
      dados: {},
    })
    openSession(c, db, p, seguro)
    return c.json({ pessoa: p, workspaces: db.workspacesOf(p.id) }, 201)
  })

  app.post('/api/account/sign-in', async (c) => {
    requireJson(c)
    const b = await body(c, z.object({ email: z.string(), senha: z.string(), codigo: z.string().optional() }))
    if (domainWorkspaces(db, b.email).some((w) => w.ajustes.sso.exigir))
      throw new RequestError(403, 'This email signs in through the company login. Use “Sign in with SSO”.')
    const ipKey = ipDe(c)
    const emailKey = b.email.trim().toLowerCase()
    const wait = Math.max(porIp.wait(ipKey), porConta.wait(emailKey), totp.wait(emailKey))
    if (wait) return rejectWithWait(c, wait)
    const p = db.personByEmail(b.email)
    if (!p || !(await checkPassword(b.senha, p.senhaHash))) {
      porIp.failed(ipKey)
      porConta.failed(emailKey)
      throw new RequestError(401, 'Email or password is incorrect.')
    }
    if (p.totp) {
      if (!b.codigo)
        return c.json(
          { erro: tr(c, 'Enter the code from your authenticator app.'), precisaCodigo: true },
          401,
        )
      const secret = await cifra.decifra(p.totp).catch(() => '')
      const step = totpStep(secret, b.codigo, Date.now(), p.totpUltimoPasso)
      if (step === null || !db.spendTotpStep(p.id, step)) {
        totp.failed(emailKey)
        porIp.failed(ipKey)
        return c.json(
          { erro: tr(c, 'That code is incorrect. Use the latest one.'), precisaCodigo: true },
          401,
        )
      }
      totp.acertou(emailKey)
    }
    porConta.acertou(emailKey)
    const { senhaHash: _, totp: __, ...pessoa } = p
    openSession(c, db, pessoa, seguro)
    return c.json({ pessoa, workspaces: db.workspacesOf(p.id) })
  })

  app.patch('/api/account', async (c) => {
    const p = eu(c)
    const b = await body(
      c,
      z.object({
        nome: name.optional(),
        foto: z
          .string()
          .max(400_000, 'the photo must be smaller than 300 KB')
          .regex(
            /^(data:image\/(png|jpeg|webp);base64,|icone:[a-z]{1,20}:[a-z]{1,20}$)/,
            'use a PNG, JPEG or WebP image',
          )
          .nullable()
          .optional(),
        idioma: z.enum(['pt-BR', 'en', 'es']).optional(),
      }),
    )
    if (b.idioma) switchTeamLanguage(db, p, b.idioma)
    return c.json(db.updatePerson(p.id, b))
  })

  const checkAgain = async (
    c: Context,
    p: { id: string; email: string },
    password: string,
    error: string,
    code?: string,
  ) => {
    const ipKey = ipDe(c)
    const emailKey = p.email.trim().toLowerCase()
    const wait = Math.max(porIp.wait(ipKey), porConta.wait(emailKey), totp.wait(emailKey))
    if (wait) return rejectWithWait(c, wait)
    const credential = db.credentials(p.id)
    if (!credential || !(await checkPassword(password, credential.senhaHash))) {
      porIp.failed(ipKey)
      porConta.failed(emailKey)
      throw new RequestError(403, error)
    }
    if (code !== undefined && credential.totp) {
      if (!code)
        return c.json(
          { erro: tr(c, 'Enter the code from your authenticator app.'), precisaCodigo: true },
          401,
        )
      const secret = await cifra.decifra(credential.totp).catch(() => '')
      const step = totpStep(secret, code, Date.now(), credential.totpUltimoPasso)
      if (step === null || !db.spendTotpStep(p.id, step)) {
        totp.failed(emailKey)
        porIp.failed(ipKey)
        return c.json(
          { erro: tr(c, 'That code is incorrect. Use the latest one.'), precisaCodigo: true },
          401,
        )
      }
      totp.acertou(emailKey)
    }
    porConta.acertou(emailKey)
    return null
  }

  const pairings = new PairingTickets()
  app.post('/api/account/password', async (c) => {
    const p = eu(c)
    const b = await body(
      c,
      z.object({
        atual: z.string(),
        nova: z.string().min(8, 'the password needs at least 8 characters').max(200),
        apagarTokens: z.boolean().optional(),
        codigo: z.string().max(20).optional(),
      }),
    )
    const reject = await checkAgain(c, p, b.atual, 'The current password is incorrect.', b.codigo ?? '')
    if (reject) return reject
    db.updatePerson(p.id, { senhaHash: await hashPassword(b.nova) })
    pedidosDeSenha.forget(p.id)
    pairings.cancelFor(p.id)
    db.closeOtherSessions(p.id, sessionHash(c))
    const deletedTokens = b.apagarTokens ? db.deleteTokens(p.id) : 0
    return c.json({ ok: true, tokensApagados: deletedTokens, tokensMantidos: db.tokensAccount(p.id) })
  })

  app.delete('/api/account', async (c) => {
    const p = eu(c)
    const b = await body(
      c,
      z.object({ senha: z.string(), codigo: z.string().max(20).optional(), confirma: z.literal(true) }),
    )
    const reject = await checkAgain(c, p, b.senha, 'The password is incorrect.', b.codigo ?? '')
    if (reject) return reject
    const stuck = db.transaction(() => {
      const my = db.workspacesOf(p.id)
      const stuck = my.filter((w) => {
        if (w.cargo !== 'owner') return false
        const m = db.members(w.id)
        return m.length > 1 && m.filter((x) => x.cargo === 'owner').length < 2
      })
      if (stuck.length > 0) return stuck
      for (const w of my) {
        const m = db.members(w.id)
        if (m.length <= 1) db.deleteWorkspace(w.id)
        else {
          db.removeMember(w.id, p.id)
          db.register({
            workspaceId: w.id,
            tipo: 'pessoa.saiu',
            atorTipo: 'person',
            atorId: p.id,
            resumo: `${p.nome} deleted their own account`,
            dados: {},
          })
        }
      }
      db.deletePerson(p.id)
      return []
    })
    if (stuck.length > 0)
      return c.json(
        {
          erro: tr(c, 'Transfer ownership of the workspaces below before deleting the account.'),
          workspaces: stuck.map((w) => ({ id: w.id, nome: w.nome })),
        },
        409,
      )
    pedidosDeSenha.forget(p.id)
    closeSession(c, db)
    return c.json({ ok: true })
  })

  app.get('/api/account/sessions', (c) => {
    const p = eu(c)
    return c.json(db.sessionsOf(p.id, sessionHash(c)))
  })

  app.delete('/api/account/sessions/:id', (c) => {
    const p = eu(c)
    if (!db.closeSessionById(p.id, c.req.param('id'))) throw new RequestError(404, 'Session not found.')
    return c.json({ ok: true })
  })

  app.post('/api/account/tokens', async (c) => {
    const p = eu(c)
    const b = await body(c, z.object({ nome: z.string().trim().min(1).max(80) }))
    const token = newPersonalToken()
    db.createSession(hashOfToken(token), p.id, 100 * 365 * 86_400_000, 'token', b.nome)
    return c.json({ token, urlInsegura: urlInsegura(cfg.PUBLIC_URL) }, 201)
  })

  app.post('/api/account/two-factor/start', (c) => {
    const p = eu(c)
    const secret = newTotpSecret()
    return c.json({ segredo: secret, link: linkTotp(secret, p.email) })
  })

  app.post('/api/account/two-factor/enable', async (c) => {
    const p = eu(c)
    const b = await body(c, z.object({ segredo: z.string().min(16).max(64), codigo: z.string() }))
    if (db.credentials(p.id)?.totp)
      throw new RequestError(409, '2FA is already on. Turn it off before changing the authenticator.')
    const key = p.email.trim().toLowerCase()
    const wait = totp.wait(key)
    if (wait) return rejectWithWait(c, wait)
    const step = totpStep(b.segredo, b.codigo)
    if (step === null) {
      totp.failed(key)
      throw new RequestError(400, 'That code is incorrect. Try the next one.')
    }
    totp.acertou(key)
    db.updatePerson(p.id, { totp: await cifra.cifra(b.segredo) })
    db.spendTotpStep(p.id, step)
    pairings.cancelFor(p.id)
    return c.json(db.person(p.id))
  })

  app.post('/api/account/two-factor/disable', async (c) => {
    const p = eu(c)
    const b = await body(c, z.object({ senha: z.string(), codigo: z.string().max(20).optional() }))
    const reject = await checkAgain(c, p, b.senha, 'The password is incorrect.', b.codigo ?? '')
    if (reject) return reject
    pairings.cancelFor(p.id)
    return c.json(db.updatePerson(p.id, { totp: null }))
  })

  app.post('/api/workspaces', async (c) => {
    const p = eu(c)
    const b = await body(c, z.object({ nome: name }))
    const w = db.createWorkspace(b.nome, p.id)
    await seed(w, p, requestLanguage(c))
    db.register({
      workspaceId: w.id,
      tipo: 'workspace.criado',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `Created the workspace ${w.nome}`,
      dados: {},
    })
    return c.json(w, 201)
  })

  const tickets = new Tickets()
  const openLocalSignIn = (c: Context) => localSignInEnabled(cfg) && ownComputerRequest(c)
  app.post('/api/system/local-sign-in', (c) => {
    doApp(c)
    if (!openLocalSignIn(c)) throw new RequestError(404, 'Not found.')
    return c.json({ bilhete: tickets.issue(), validadeS: TICKET_VALIDITY_MS / 1000 })
  })
  app.get('/api/account/sign-in-this-computer', (c) => c.json({ disponivel: openLocalSignIn(c) }))
  app.post('/api/account/sign-in-this-computer', async (c) => {
    if (!openLocalSignIn(c)) throw new RequestError(404, 'Not found.')
    const ipKey = ipDe(c)
    const wait = porIp.wait(ipKey)
    if (wait) return rejectWithWait(c, wait)
    const b = await body(c, z.object({ bilhete: z.string().min(1).max(200) }))
    const owner = tickets.spend(b.bilhete) ? db.oldestPerson() : null
    if (!owner) {
      porIp.failed(ipKey)
      throw new RequestError(401, 'Invalid or expired ticket.')
    }
    openSession(c, db, owner, seguro, { duracaoMs: LOCAL_SIGN_IN_DURATION_MS, nome: 'Este computador' })
    for (const w of db.workspacesOf(owner.id))
      db.register({
        workspaceId: w.id,
        tipo: 'conta.entrada_local',
        atorTipo: 'person',
        atorId: owner.id,
        resumo: `${owner.nome} signed in on this computer, without a password`,
        dados: {
          origem: 'loopback',
          validadeH: LOCAL_SIGN_IN_DURATION_MS / 3600_000,
          ...(owner.doisFatores ? { totpPulado: true } : {}),
        },
      })
    return c.json({ pessoa: owner, workspaces: db.workspacesOf(owner.id) })
  })

  app.post('/api/account/pair-phone', (c) => {
    const p = requestPerson(c, db)
    if (!p || !sessionHash(c)) throw new RequestError(401, 'Sign in to your account.')
    const ticket = pairings.issue(p.id)
    return c.json({
      bilhete: ticket,
      url: pairingAddress(cfg.PUBLIC_URL, ticket),
      validadeS: PAIRING_VALIDITY_MS / 1000,
    })
  })
  app.post('/api/account/pair-phone/view', async (c) => {
    requireJson(c)
    const ipKey = ipDe(c)
    const wait = Math.max(porIp.wait(ipKey), porVerPareamento.wait(ipKey))
    if (wait) return rejectWithWait(c, wait)
    porVerPareamento.failed(ipKey)
    const b = await body(c, z.object({ bilhete: z.string().min(1).max(200) }))
    const v = pairings.spy(b.bilhete)
    const person = v ? db.person(v.pessoaId) : null
    if (!v || !person) {
      porIp.failed(ipKey)
      throw new RequestError(401, 'Invalid or expired ticket.')
    }
    return c.json({
      nome: person.nome,
      dispositivo: browserName(c.req.header('user-agent') ?? ''),
      restaS: v.restaS,
      validadeDias: PHONE_SESSION_DURATION_MS / 86_400_000,
    })
  })
  app.post('/api/account/pair-phone/sign-in', async (c) => {
    requireJson(c)
    const ipKey = ipDe(c)
    const wait = porIp.wait(ipKey)
    if (wait) return rejectWithWait(c, wait)
    const b = await body(
      c,
      z.object({
        bilhete: z.string().min(1).max(200),
        app: z.boolean().optional(),
        aparelho: z.string().trim().max(60).optional(),
      }),
    )
    const owner = pairings.spend(b.bilhete)
    const person = owner ? db.person(owner) : null
    if (!person) {
      porIp.failed(ipKey)
      throw new RequestError(401, 'Invalid or expired ticket.')
    }
    const session = b.app
      ? openAppSession(
          db,
          person,
          PHONE_SESSION_DURATION_MS,
          `broto app: ${[...(b.aparelho ?? '')].filter((ch) => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) !== 127).join('') || 'phone'}`,
        )
      : null
    if (!session)
      openSession(c, db, person, seguro, {
        duracaoMs: PHONE_SESSION_DURATION_MS,
        nome: `Celular: ${browserName(c.req.header('user-agent') ?? '')}`,
      })
    for (const w of db.workspacesOf(person.id))
      db.register({
        workspaceId: w.id,
        tipo: 'conta.celular_pareado',
        atorTipo: 'person',
        atorId: person.id,
        resumo: `${person.nome} paired a phone by QR`,
        dados: { validadeDias: PHONE_SESSION_DURATION_MS / 86_400_000, app: !!session },
      })
    return c.json({
      pessoa: person,
      workspaces: db.workspacesOf(person.id),
      ...(session ? { sessao: session } : {}),
    })
  })

  app.post('/api/account/sign-out', (c) => {
    const who = requestPerson(c, db)
    if (who) pairings.cancelFor(who.id)
    closeSession(c, db)
    return c.json({ ok: true })
  })

  app.get('/api/account', (c) => {
    const p = requestPerson(c, db)
    if (!p) return c.json({ pessoa: null, primeiroAcesso: db.countPeople() === 0 })
    const workspaces = db.workspacesOf(p.id)
    const withoutHttps = urlInsegura(cfg.PUBLIC_URL) && workspaces.some((w) => w.cargo === 'owner')
    return c.json({ pessoa: p, workspaces, ...(withoutHttps ? { semHttps: true } : {}) })
  })
}
