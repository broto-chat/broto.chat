import { timingSafeEqual } from 'node:crypto'
import type { Db } from '@broto/db'
import {
  type Department,
  describeError,
  type Id,
  type Notice,
  type Person,
  type TeamMember,
} from '@broto/types'
import type { Context, Env, Hono } from 'hono'
import { hashPassword } from '../auth'
import type { RouteContext } from '../http/context'
import { createNewPerson } from '../newPerson'
import { hashTokenScim, newTokenScim } from '../scim'
import { domainOf, random } from '../sso'

type Json = Record<string, unknown>

class ScimError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly tipo?: string,
  ) {
    super(message)
  }
}

const equal = (a: string, b: string) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

function eqFilter(f: string | undefined) {
  if (!f) return null
  const m = f.match(/^\s*([\w.]+)\s+eq\s+"((?:[^"\\]|\\.)*)"\s*$/i)
  if (!m) throw new ScimError(400, 'Only "attribute eq value" filters are accepted.', 'invalidFilter')
  return { atributo: (m[1] ?? '').toLowerCase(), valor: (m[2] ?? '').replace(/\\"/g, '"') }
}

function addScimRoutes<E extends Env>(d: {
  app: Hono<E>
  db: Db
  avisa: (ws: Id, a: Notice) => void
  publico: string
  stopDeparted: () => void
}) {
  const { app, db, avisa } = d

  const base = (ws: Id) => `${d.publico}/scim/v2/${ws}`

  const user = (ws: Id, p: Person, m: TeamMember | null): Json => {
    const [data, ...rest] = p.nome.split(' ')
    return {
      schemas: [USER],
      id: p.id,
      userName: p.email,
      name: { formatted: p.nome, givenName: data ?? '', familyName: rest.join(' ') },
      displayName: p.nome,
      emails: [{ value: p.email, primary: true, type: 'work' }],
      active: Boolean(m),
      groups: (m?.setores ?? []).map((id) => ({ value: id, $ref: `${base(ws)}/Groups/${id}` })),
      meta: {
        resourceType: 'User',
        created: new Date(p.criadoEm).toISOString(),
        location: `${base(ws)}/Users/${p.id}`,
      },
    }
  }

  const group = (ws: Id, s: Department): Json => ({
    schemas: [GROUP],
    id: s.id,
    displayName: s.nome,
    members: db
      .members(ws)
      .filter((m) => m.setores.includes(s.id))
      .map((m) => ({ value: m.id, display: m.email })),
    meta: { resourceType: 'Group', location: `${base(ws)}/Groups/${s.id}` },
  })

  const list = (c: Context<E>, items: Json[]) => {
    const start = Math.max(1, Number(c.req.query('startIndex') ?? 1) || 1)
    const count = Math.min(200, Math.max(0, Number(c.req.query('count') ?? 100) || 100))
    return {
      schemas: [LIST],
      totalResults: items.length,
      startIndex: start,
      itemsPerPage: Math.min(count, Math.max(0, items.length - start + 1)),
      Resources: items.slice(start - 1, start - 1 + count),
    }
  }

  const autentica = (c: Context<E>) => {
    const wsId = c.req.param('ws') ?? ''
    const ws = db.workspace(wsId)
    const saved = ws ? db.tokenScim(ws.id) : null
    const veio = (c.req.header('authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!ws || !saved || !ws.ajustes.sso.scim || !veio || !equal(hashTokenScim(veio), saved.hash))
      throw new ScimError(401, 'Invalid SCIM token.')
    db.usedTokenScim(ws.id)
    return ws
  }

  const register = (ws: Id, type: string, summary: string, data: Json) =>
    db.register({
      workspaceId: ws,
      tipo: type,
      atorTipo: 'system',
      atorId: null,
      resumo: `SCIM: ${summary}`,
      dados: data,
    })

  const desativa = (ws: Id, p: Person) => {
    const m = db.member(ws, p.id)
    if (!m) return
    if (m.cargo === 'owner')
      throw new ScimError(
        409,
        'An owner cannot be deactivated through SCIM: transfer ownership in broto first.',
      )
    db.removeMember(ws, p.id)
    d.stopDeparted()
    register(ws, 'pessoa.saiu', `${p.nome} deactivated by the provider`, { pessoaId: p.id })
    avisa(ws, { tipo: 'membros' })
  }

  const enable = (ws: Id, p: Person) => {
    if (db.member(ws, p.id)) return
    const w = db.workspace(ws)
    db.addMember(ws, p.id, w?.ajustes.sso.cargoPadrao ?? 'member')
    register(ws, 'pessoa.entrou', `${p.nome} joined through the provider`, { pessoaId: p.id })
    avisa(ws, { tipo: 'membros' })
  }

  const emailOf = (b: Json) => {
    const emails = Array.isArray(b.emails) ? (b.emails as Json[]) : []
    const main = emails.find((e) => e.primary) ?? emails[0]
    const e = String((main?.value as string) ?? b.userName ?? '')
      .trim()
      .toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))
      throw new ScimError(400, 'userName or emails must be an email address.', 'invalidValue')
    return e
  }
  const nameOf = (b: Json, email: string) => {
    const n = (b.name ?? {}) as Json
    return String(
      b.displayName ||
        n.formatted ||
        [n.givenName, n.familyName].filter(Boolean).join(' ') ||
        email.split('@')[0] ||
        email,
    )
      .trim()
      .slice(0, 120)
  }

  const wsPerson = (ws: Id, id: string) => {
    const p = db.person(id)
    if (!p || !(db.member(ws, p.id) || db.events(ws, 1, { dado: ['pessoaId', p.id] }).length))
      throw new ScimError(404, 'User not found.')
    return p
  }

  const reply = (fn: (c: Context<E>) => Promise<Response> | Response) => async (c: Context<E>) => {
    try {
      return await fn(c)
    } catch (e) {
      const x = e instanceof ScimError ? e : new ScimError(500, 'Internal error.')
      if (!(e instanceof ScimError)) console.error('[scim]', describeError(e))
      return c.json(
        {
          schemas: [ERROR],
          status: String(x.status),
          detail: x.message,
          ...(x.tipo ? { scimType: x.tipo } : {}),
        },
        x.status as 400,
        { 'content-type': 'application/scim+json' },
      )
    }
  }
  const scim = (c: Context<E>, body: unknown, status = 200) =>
    c.json(body as Json, status as 200, { 'content-type': 'application/scim+json' })
  const bodyOf = async (c: Context<E>) => {
    try {
      return (await c.req.json()) as Json
    } catch {
      throw new ScimError(400, 'Invalid body.', 'invalidSyntax')
    }
  }

  const r = '/scim/v2/:ws'

  app.get(
    `${r}/ServiceProviderConfig`,
    reply((c) => {
      autentica(c)
      return scim(c, {
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig'],
        patch: { supported: true },
        bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
        filter: { supported: true, maxResults: 200 },
        changePassword: { supported: false },
        sort: { supported: false },
        etag: { supported: false },
        authenticationSchemes: [{ type: 'oauthbearertoken', name: 'Bearer', description: 'Workspace token' }],
      })
    }),
  )

  app.get(
    `${r}/Users`,
    reply((c) => {
      const ws = autentica(c)
      const f = eqFilter(c.req.query('filter'))
      let people = db.members(ws.id).flatMap((m) => {
        const p = db.person(m.id)
        return p ? [{ p, m }] : []
      })
      if (f) {
        if (f.atributo === 'username' || f.atributo === 'emails.value' || f.atributo === 'emails') {
          const p = db.personByEmail(f.valor.toLowerCase())
          people = p ? [{ p: db.person(p.id) as Person, m: db.member(ws.id, p.id) as TeamMember }] : []
          if (p && !people[0]?.m && !db.events(ws.id, 1, { dado: ['pessoaId', p.id] }).length) people = []
        } else if (f.atributo === 'id') people = people.filter((x) => x.p.id === f.valor)
        else throw new ScimError(400, `Filtering by ${f.atributo} is not accepted.`, 'invalidFilter')
      }
      return scim(
        c,
        list(
          c,
          people.map(({ p, m }) => user(ws.id, p, m)),
        ),
      )
    }),
  )

  app.get(
    `${r}/Users/:id`,
    reply((c) => {
      const ws = autentica(c)
      const p = wsPerson(ws.id, c.req.param('id') ?? '')
      return scim(c, user(ws.id, p, db.member(ws.id, p.id)))
    }),
  )

  app.post(
    `${r}/Users`,
    reply(async (c) => {
      const ws = autentica(c)
      const b = await bodyOf(c)
      const email = emailOf(b)
      const existing = db.personByEmail(email)
      if (existing && db.member(ws.id, existing.id))
        throw new ScimError(409, 'That person is already on the team.', 'uniqueness')
      if (existing && db.ssoDomainOwner(domainOf(email)) !== ws.id)
        throw new ScimError(
          403,
          'That account already exists and this workspace has not proven the email domain.',
        )
      const p = existing
        ? (db.person(existing.id) as Person)
        : createNewPerson(db, email, nameOf(b, email), await hashPassword(random(32)))
      if (!existing) db.enableSso(ws.id, p.id, { origem: '', sujeito: '', dona: true })
      if (b.active !== false) enable(ws.id, p)
      return scim(c, user(ws.id, p, db.member(ws.id, p.id)), 201)
    }),
  )

  app.put(
    `${r}/Users/:id`,
    reply(async (c) => {
      const ws = autentica(c)
      const p = wsPerson(ws.id, c.req.param('id') ?? '')
      const b = await bodyOf(c)
      if (b.active === false) desativa(ws.id, p)
      else enable(ws.id, p)
      return scim(c, user(ws.id, p, db.member(ws.id, p.id)))
    }),
  )

  app.patch(
    `${r}/Users/:id`,
    reply(async (c) => {
      const ws = autentica(c)
      const p = wsPerson(ws.id, c.req.param('id') ?? '')
      const b = await bodyOf(c)
      if (!(b.schemas as string[] | undefined)?.includes(PATCH))
        throw new ScimError(400, 'Expected a PatchOp.', 'invalidSyntax')
      for (const op of (b.Operations ?? []) as Json[]) {
        const type = String(op.op ?? '').toLowerCase()
        if (type !== 'replace' && type !== 'add') continue
        const path = String(op.path ?? '').toLowerCase()
        const value = path === 'active' ? op.value : (op.value as Json | undefined)?.active
        if (value === undefined) continue
        const enabled = value === true || String(value).toLowerCase() === 'true'
        if (enabled) enable(ws.id, p)
        else desativa(ws.id, p)
      }
      return scim(c, user(ws.id, p, db.member(ws.id, p.id)))
    }),
  )

  app.delete(
    `${r}/Users/:id`,
    reply((c) => {
      const ws = autentica(c)
      const p = wsPerson(ws.id, c.req.param('id') ?? '')
      desativa(ws.id, p)
      return c.body(null, 204)
    }),
  )

  const changeMembers = (ws: Id, departmentId: Id, ids: Id[], enter: boolean) => {
    for (const id of ids) {
      const m = db.member(ws, id)
      if (!m) continue
      const departments = enter
        ? [...new Set([...m.setores, departmentId])]
        : m.setores.filter((x) => x !== departmentId)
      db.changeMemberView(ws, id, { setores: departments })
    }
    avisa(ws, { tipo: 'membros' })
  }
  const idsOf = (v: unknown) =>
    Array.isArray(v) ? (v as Json[]).map((x) => String(x.value ?? '')).filter(Boolean) : []

  const wsDepartment = (ws: Id, id: string) => {
    const s = db.departments(ws).find((x) => x.id === id)
    if (!s) throw new ScimError(404, 'Group not found.')
    return s
  }

  app.get(
    `${r}/Groups`,
    reply((c) => {
      const ws = autentica(c)
      const f = eqFilter(c.req.query('filter'))
      let departments = db.departments(ws.id)
      if (f?.atributo === 'displayname') departments = departments.filter((s) => s.nome === f.valor)
      else if (f?.atributo === 'id') departments = departments.filter((s) => s.id === f.valor)
      else if (f) throw new ScimError(400, `Filtering by ${f.atributo} is not accepted.`, 'invalidFilter')
      return scim(
        c,
        list(
          c,
          departments.map((s) => group(ws.id, s)),
        ),
      )
    }),
  )

  app.get(
    `${r}/Groups/:id`,
    reply((c) => {
      const ws = autentica(c)
      return scim(c, group(ws.id, wsDepartment(ws.id, c.req.param('id') ?? '')))
    }),
  )

  app.post(
    `${r}/Groups`,
    reply(async (c) => {
      const ws = autentica(c)
      const b = await bodyOf(c)
      const name = String(b.displayName ?? '')
        .trim()
        .slice(0, 80)
      if (!name) throw new ScimError(400, 'displayName is required.', 'invalidValue')
      const s =
        db.departments(ws.id).find((x) => x.nome === name) ??
        db.createDepartment(ws.id, { nome: name, cor: 'bleu' })
      changeMembers(ws.id, s.id, idsOf(b.members), true)
      register(ws.id, 'setor.criado', `group ${name}`, { setorId: s.id })
      return scim(c, group(ws.id, s), 201)
    }),
  )

  app.patch(
    `${r}/Groups/:id`,
    reply(async (c) => {
      const ws = autentica(c)
      const s = wsDepartment(ws.id, c.req.param('id') ?? '')
      const b = await bodyOf(c)
      for (const op of (b.Operations ?? []) as Json[]) {
        const type = String(op.op ?? '').toLowerCase()
        const path = String(op.path ?? '')
        const target = path.match(/^members\[value eq "([^"]+)"\]$/i)?.[1]
        if (type === 'add' && /^members$/i.test(path)) changeMembers(ws.id, s.id, idsOf(op.value), true)
        else if (type === 'remove' && target) changeMembers(ws.id, s.id, [target], false)
        else if (type === 'remove' && /^members$/i.test(path))
          changeMembers(ws.id, s.id, idsOf(op.value), false)
        else if (type === 'replace' && /^members$/i.test(path)) {
          const current = db
            .members(ws.id)
            .filter((m) => m.setores.includes(s.id))
            .map((m) => m.id)
          changeMembers(ws.id, s.id, current, false)
          changeMembers(ws.id, s.id, idsOf(op.value), true)
        } else if (type === 'replace') {
          const name = String(
            (path === 'displayName' ? op.value : (op.value as Json)?.displayName) ?? '',
          ).trim()
          if (name) db.updateDepartment(s.id, { nome: name.slice(0, 80) })
        }
      }
      return scim(c, group(ws.id, wsDepartment(ws.id, s.id)))
    }),
  )

  app.delete(
    `${r}/Groups/:id`,
    reply((c) => {
      const ws = autentica(c)
      const s = wsDepartment(ws.id, c.req.param('id') ?? '')
      const current = db
        .members(ws.id)
        .filter((m) => m.setores.includes(s.id))
        .map((m) => m.id)
      changeMembers(ws.id, s.id, current, false)
      register(
        ws.id,
        'setor.desligado',
        `group ${s.nome} deleted at the provider; the department was left without the people`,
        {
          setorId: s.id,
        },
      )
      return c.body(null, 204)
    }),
  )
}

const USER = 'urn:ietf:params:scim:schemas:core:2.0:User'
const GROUP = 'urn:ietf:params:scim:schemas:core:2.0:Group'
const LIST = 'urn:ietf:params:scim:api:messages:2.0:ListResponse'
const ERROR = 'urn:ietf:params:scim:api:messages:2.0:Error'
const PATCH = 'urn:ietf:params:scim:api:messages:2.0:PatchOp'

export function scimRoutes({ app, w, cfg, db, exige, avisa, motor }: RouteContext) {
  addScimRoutes({
    app,
    db,
    publico: cfg.PUBLIC_URL,
    avisa: (ws, a) => avisa(ws, a),
    stopDeparted: () => motor.stopDeparted(),
  })

  w.get('/scim', (c) => {
    exige(c, 'workspace.ajustes')
    const ws = c.get('workspace')
    const t = db.tokenScim(ws.id)
    return c.json({
      url: `${cfg.PUBLIC_URL}/scim/v2/${ws.id}`,
      token: t ? { criadoEm: t.criadoEm, usadoEm: t.usadoEm } : null,
    })
  })

  w.post('/scim/token', (c) => {
    exige(c, 'workspace.ajustes')
    exige(c, 'pessoas.gerenciar')
    const ws = c.get('workspace')
    const token = newTokenScim()
    db.setTokenScim(ws.id, hashTokenScim(token))
    db.register({
      workspaceId: ws.id,
      tipo: 'scim.token',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: 'Generated a new SCIM token (the previous one stopped working)',
      dados: {},
    })
    return c.json({ token, url: `${cfg.PUBLIC_URL}/scim/v2/${ws.id}` }, 201)
  })

  w.delete('/scim/token', (c) => {
    exige(c, 'workspace.ajustes')
    const ws = c.get('workspace')
    db.setTokenScim(ws.id, null)
    db.register({
      workspaceId: ws.id,
      tipo: 'scim.token',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: 'Revoked the SCIM token',
      dados: {},
    })
    return c.json({ ok: true })
  })
}
