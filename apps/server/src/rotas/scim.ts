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
import { hashSenha } from '../auth'
import type { RouteContext } from '../http/context'
import { hashTokenScim, novoTokenScim } from '../scim'
import { aleatorio, dominioDe } from '../sso'

type Json = Record<string, unknown>

class ErroScim extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
    readonly tipo?: string,
  ) {
    super(mensagem)
  }
}

const iguais = (a: string, b: string) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

function filtroEq(f: string | undefined) {
  if (!f) return null
  const m = f.match(/^\s*([\w.]+)\s+eq\s+"((?:[^"\\]|\\.)*)"\s*$/i)
  if (!m) throw new ErroScim(400, 'Only "attribute eq value" filters are accepted.', 'invalidFilter')
  return { atributo: (m[1] ?? '').toLowerCase(), valor: (m[2] ?? '').replace(/\\"/g, '"') }
}

function rotasScim<E extends Env>(d: {
  app: Hono<E>
  db: Db
  avisa: (ws: Id, a: Notice) => void
  publico: string
}) {
  const { app, db, avisa } = d

  const base = (ws: Id) => `${d.publico}/scim/v2/${ws}`

  const usuario = (ws: Id, p: Person, m: TeamMember | null): Json => {
    const [dado, ...resto] = p.nome.split(' ')
    return {
      schemas: [USER],
      id: p.id,
      userName: p.email,
      name: { formatted: p.nome, givenName: dado ?? '', familyName: resto.join(' ') },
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

  const grupo = (ws: Id, s: Department): Json => ({
    schemas: [GROUP],
    id: s.id,
    displayName: s.nome,
    members: db
      .members(ws)
      .filter((m) => m.setores.includes(s.id))
      .map((m) => ({ value: m.id, display: m.email })),
    meta: { resourceType: 'Group', location: `${base(ws)}/Groups/${s.id}` },
  })

  const lista = (c: Context<E>, itens: Json[]) => {
    const inicio = Math.max(1, Number(c.req.query('startIndex') ?? 1) || 1)
    const quantos = Math.min(200, Math.max(0, Number(c.req.query('count') ?? 100) || 100))
    return {
      schemas: [LISTA],
      totalResults: itens.length,
      startIndex: inicio,
      itemsPerPage: Math.min(quantos, Math.max(0, itens.length - inicio + 1)),
      Resources: itens.slice(inicio - 1, inicio - 1 + quantos),
    }
  }

  const autentica = (c: Context<E>) => {
    const wsId = c.req.param('ws') ?? ''
    const ws = db.workspace(wsId)
    const guardado = ws ? db.tokenScim(ws.id) : null
    const veio = (c.req.header('authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!ws || !guardado || !ws.ajustes.sso.scim || !veio || !iguais(hashTokenScim(veio), guardado.hash))
      throw new ErroScim(401, 'Invalid SCIM token.')
    db.usedTokenScim(ws.id)
    return ws
  }

  const registra = (ws: Id, tipo: string, resumo: string, dados: Json) =>
    db.register({
      workspaceId: ws,
      tipo,
      atorTipo: 'system',
      atorId: null,
      resumo: `SCIM: ${resumo}`,
      dados,
    })

  const desativa = (ws: Id, p: Person) => {
    const m = db.member(ws, p.id)
    if (!m) return
    if (m.cargo === 'owner')
      throw new ErroScim(
        409,
        'An owner cannot be deactivated through SCIM: transfer ownership in broto first.',
      )
    db.removeMember(ws, p.id)
    registra(ws, 'pessoa.saiu', `${p.nome} deactivated by the provider`, { pessoaId: p.id })
    avisa(ws, { tipo: 'membros' })
  }

  const ativa = (ws: Id, p: Person) => {
    if (db.member(ws, p.id)) return
    const w = db.workspace(ws)
    db.addMember(ws, p.id, w?.ajustes.sso.cargoPadrao ?? 'member')
    registra(ws, 'pessoa.entrou', `${p.nome} joined through the provider`, { pessoaId: p.id })
    avisa(ws, { tipo: 'membros' })
  }

  const emailDe = (b: Json) => {
    const emails = Array.isArray(b.emails) ? (b.emails as Json[]) : []
    const principal = emails.find((e) => e.primary) ?? emails[0]
    const e = String((principal?.value as string) ?? b.userName ?? '')
      .trim()
      .toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))
      throw new ErroScim(400, 'userName or emails must be an email address.', 'invalidValue')
    return e
  }
  const nomeDe = (b: Json, email: string) => {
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

  const pessoaDoWs = (ws: Id, id: string) => {
    const p = db.person(id)
    if (!p || !(db.member(ws, p.id) || db.events(ws, 1, { dado: ['pessoaId', p.id] }).length))
      throw new ErroScim(404, 'User not found.')
    return p
  }

  const responde = (fn: (c: Context<E>) => Promise<Response> | Response) => async (c: Context<E>) => {
    try {
      return await fn(c)
    } catch (e) {
      const x = e instanceof ErroScim ? e : new ErroScim(500, 'Internal error.')
      if (!(e instanceof ErroScim)) console.error('[scim]', describeError(e))
      return c.json(
        {
          schemas: [ERRO],
          status: String(x.status),
          detail: x.message,
          ...(x.tipo ? { scimType: x.tipo } : {}),
        },
        x.status as 400,
        { 'content-type': 'application/scim+json' },
      )
    }
  }
  const scim = (c: Context<E>, corpo: unknown, status = 200) =>
    c.json(corpo as Json, status as 200, { 'content-type': 'application/scim+json' })
  const corpoDe = async (c: Context<E>) => {
    try {
      return (await c.req.json()) as Json
    } catch {
      throw new ErroScim(400, 'Invalid body.', 'invalidSyntax')
    }
  }

  const r = '/scim/v2/:ws'

  app.get(
    `${r}/ServiceProviderConfig`,
    responde((c) => {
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
    responde((c) => {
      const ws = autentica(c)
      const f = filtroEq(c.req.query('filter'))
      let pessoas = db.members(ws.id).flatMap((m) => {
        const p = db.person(m.id)
        return p ? [{ p, m }] : []
      })
      if (f) {
        if (f.atributo === 'username' || f.atributo === 'emails.value' || f.atributo === 'emails') {
          const p = db.personByEmail(f.valor.toLowerCase())
          pessoas = p ? [{ p: db.person(p.id) as Person, m: db.member(ws.id, p.id) as TeamMember }] : []
          if (p && !pessoas[0]?.m && !db.events(ws.id, 1, { dado: ['pessoaId', p.id] }).length) pessoas = []
        } else if (f.atributo === 'id') pessoas = pessoas.filter((x) => x.p.id === f.valor)
        else throw new ErroScim(400, `Filtering by ${f.atributo} is not accepted.`, 'invalidFilter')
      }
      return scim(
        c,
        lista(
          c,
          pessoas.map(({ p, m }) => usuario(ws.id, p, m)),
        ),
      )
    }),
  )

  app.get(
    `${r}/Users/:id`,
    responde((c) => {
      const ws = autentica(c)
      const p = pessoaDoWs(ws.id, c.req.param('id') ?? '')
      return scim(c, usuario(ws.id, p, db.member(ws.id, p.id)))
    }),
  )

  app.post(
    `${r}/Users`,
    responde(async (c) => {
      const ws = autentica(c)
      const b = await corpoDe(c)
      const email = emailDe(b)
      const existente = db.personByEmail(email)
      if (existente && db.member(ws.id, existente.id))
        throw new ErroScim(409, 'That person is already on the team.', 'uniqueness')
      if (existente && db.ssoDomainOwner(dominioDe(email)) !== ws.id)
        throw new ErroScim(
          403,
          'That account already exists and this workspace has not proven the email domain.',
        )
      const p = existente
        ? (db.person(existente.id) as Person)
        : db.createPerson(email, nomeDe(b, email), await hashSenha(aleatorio(32)))
      if (!existente) db.enableSso(ws.id, p.id, { origem: '', sujeito: '', dona: true })
      if (b.active !== false) ativa(ws.id, p)
      return scim(c, usuario(ws.id, p, db.member(ws.id, p.id)), 201)
    }),
  )

  app.put(
    `${r}/Users/:id`,
    responde(async (c) => {
      const ws = autentica(c)
      const p = pessoaDoWs(ws.id, c.req.param('id') ?? '')
      const b = await corpoDe(c)
      if (b.active === false) desativa(ws.id, p)
      else ativa(ws.id, p)
      return scim(c, usuario(ws.id, p, db.member(ws.id, p.id)))
    }),
  )

  app.patch(
    `${r}/Users/:id`,
    responde(async (c) => {
      const ws = autentica(c)
      const p = pessoaDoWs(ws.id, c.req.param('id') ?? '')
      const b = await corpoDe(c)
      if (!(b.schemas as string[] | undefined)?.includes(PATCH))
        throw new ErroScim(400, 'Expected a PatchOp.', 'invalidSyntax')
      for (const op of (b.Operations ?? []) as Json[]) {
        const tipo = String(op.op ?? '').toLowerCase()
        if (tipo !== 'replace' && tipo !== 'add') continue
        const caminho = String(op.path ?? '').toLowerCase()
        const valor = caminho === 'active' ? op.value : (op.value as Json | undefined)?.active
        if (valor === undefined) continue
        const ligado = valor === true || String(valor).toLowerCase() === 'true'
        if (ligado) ativa(ws.id, p)
        else desativa(ws.id, p)
      }
      return scim(c, usuario(ws.id, p, db.member(ws.id, p.id)))
    }),
  )

  app.delete(
    `${r}/Users/:id`,
    responde((c) => {
      const ws = autentica(c)
      const p = pessoaDoWs(ws.id, c.req.param('id') ?? '')
      desativa(ws.id, p)
      return c.body(null, 204)
    }),
  )

  const mudaMembros = (ws: Id, setorId: Id, ids: Id[], entra: boolean) => {
    for (const id of ids) {
      const m = db.member(ws, id)
      if (!m) continue
      const setores = entra ? [...new Set([...m.setores, setorId])] : m.setores.filter((x) => x !== setorId)
      db.changeMemberView(ws, id, { setores })
    }
    avisa(ws, { tipo: 'membros' })
  }
  const idsDe = (v: unknown) =>
    Array.isArray(v) ? (v as Json[]).map((x) => String(x.value ?? '')).filter(Boolean) : []

  const setorDoWs = (ws: Id, id: string) => {
    const s = db.departments(ws).find((x) => x.id === id)
    if (!s) throw new ErroScim(404, 'Group not found.')
    return s
  }

  app.get(
    `${r}/Groups`,
    responde((c) => {
      const ws = autentica(c)
      const f = filtroEq(c.req.query('filter'))
      let setores = db.departments(ws.id)
      if (f?.atributo === 'displayname') setores = setores.filter((s) => s.nome === f.valor)
      else if (f?.atributo === 'id') setores = setores.filter((s) => s.id === f.valor)
      else if (f) throw new ErroScim(400, `Filtering by ${f.atributo} is not accepted.`, 'invalidFilter')
      return scim(
        c,
        lista(
          c,
          setores.map((s) => grupo(ws.id, s)),
        ),
      )
    }),
  )

  app.get(
    `${r}/Groups/:id`,
    responde((c) => {
      const ws = autentica(c)
      return scim(c, grupo(ws.id, setorDoWs(ws.id, c.req.param('id') ?? '')))
    }),
  )

  app.post(
    `${r}/Groups`,
    responde(async (c) => {
      const ws = autentica(c)
      const b = await corpoDe(c)
      const nome = String(b.displayName ?? '')
        .trim()
        .slice(0, 80)
      if (!nome) throw new ErroScim(400, 'displayName is required.', 'invalidValue')
      const s =
        db.departments(ws.id).find((x) => x.nome === nome) ??
        db.createDepartment(ws.id, { nome, cor: 'bleu' })
      mudaMembros(ws.id, s.id, idsDe(b.members), true)
      registra(ws.id, 'setor.criado', `group ${nome}`, { setorId: s.id })
      return scim(c, grupo(ws.id, s), 201)
    }),
  )

  app.patch(
    `${r}/Groups/:id`,
    responde(async (c) => {
      const ws = autentica(c)
      const s = setorDoWs(ws.id, c.req.param('id') ?? '')
      const b = await corpoDe(c)
      for (const op of (b.Operations ?? []) as Json[]) {
        const tipo = String(op.op ?? '').toLowerCase()
        const caminho = String(op.path ?? '')
        const alvo = caminho.match(/^members\[value eq "([^"]+)"\]$/i)?.[1]
        if (tipo === 'add' && /^members$/i.test(caminho)) mudaMembros(ws.id, s.id, idsDe(op.value), true)
        else if (tipo === 'remove' && alvo) mudaMembros(ws.id, s.id, [alvo], false)
        else if (tipo === 'remove' && /^members$/i.test(caminho))
          mudaMembros(ws.id, s.id, idsDe(op.value), false)
        else if (tipo === 'replace' && /^members$/i.test(caminho)) {
          const atuais = db
            .members(ws.id)
            .filter((m) => m.setores.includes(s.id))
            .map((m) => m.id)
          mudaMembros(ws.id, s.id, atuais, false)
          mudaMembros(ws.id, s.id, idsDe(op.value), true)
        } else if (tipo === 'replace') {
          const nome = String(
            (caminho === 'displayName' ? op.value : (op.value as Json)?.displayName) ?? '',
          ).trim()
          if (nome) db.updateDepartment(s.id, { nome: nome.slice(0, 80) })
        }
      }
      return scim(c, grupo(ws.id, setorDoWs(ws.id, s.id)))
    }),
  )

  app.delete(
    `${r}/Groups/:id`,
    responde((c) => {
      const ws = autentica(c)
      const s = setorDoWs(ws.id, c.req.param('id') ?? '')
      const atuais = db
        .members(ws.id)
        .filter((m) => m.setores.includes(s.id))
        .map((m) => m.id)
      mudaMembros(ws.id, s.id, atuais, false)
      registra(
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
const LISTA = 'urn:ietf:params:scim:api:messages:2.0:ListResponse'
const ERRO = 'urn:ietf:params:scim:api:messages:2.0:Error'
const PATCH = 'urn:ietf:params:scim:api:messages:2.0:PatchOp'

export function rotas({ app, w, cfg, db, exige, avisa }: RouteContext) {
  rotasScim({ app, db, publico: cfg.PUBLIC_URL, avisa: (ws, a) => avisa(ws, a) })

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
    const ws = c.get('workspace')
    const token = novoTokenScim()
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
