import {
  ALL_PERMISSIONS,
  changesCompanyLogin,
  inLanguage,
  mayChangeCompanyLogin,
  mayGiveBaseRole,
  networkException,
  newGroupAssignments,
  type Permission,
  PROVIDER_IDS,
  PROVIDERS,
  replacesLoginProvider,
  TOOL_GROUPS,
  validWorkspaceSymbol,
} from '@broto/types'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { requestLanguage } from '../http/language'
import { body, ofWs, RequestError } from '../http/request'
import { publicSso, ssoSchema, wsPolicySchema } from '../http/schemas'
import { ownsServer } from '../http/serverOwner'

export function workspaceRoutes({
  w,
  db,
  avisa,
  motor,
  previas,
  usoDaPessoa,
  leitor,
  permissoes,
  visao,
  doEscopo,
  registraMudancaDaTela,
  exige,
}: RouteContext) {
  w.get('/preview', async (c) => {
    const url = c.req.query('url') ?? ''
    if (url.length > 2000) throw new RequestError(400, 'Address too long.')
    const preview = await previas.preview(url)
    c.header('cache-control', 'private, max-age=3600')
    return c.json({ previa: preview })
  })

  w.get('/', (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const v = visao(c)
    const l = leitor(c)
    return c.json({
      workspace: { ...ws, ajustes: { ...ws.ajustes, sso: publicSso(ws.ajustes.sso, permissoes(c)) } },
      cargo: c.get('cargo'),
      permissoes: [...permissoes(c)],
      escopo: v.escopo,
      membros: db.members(ws.id),
      setores: v.setores,
      cargosTime: db.teamRoles(ws.id),
      meuUso: usoDaPessoa(ws, p.id),
      agentes: v.agentes,
      conversas: db.conversationsOf(ws.id, p.id),
      aprovacoes: db
        .approvals(ws.id, 'pending')
        .filter((a) => v.ve(a.agenteId))
        .map(l.aprovacao),
      propostas: db.proposals(ws.id, 'open').filter((x) => v.ve(x.agenteId)),
      habilidades: doEscopo(c, db.skills(ws.id), (h) => h.agenteId),
      conexoes: db.connections(ws.id),
      integracoes: db.integrations(ws.id).map((x) => ({ id: x.id, nome: x.nome })),
      maquinas: db.machines(ws.id),
      ...inLanguage(requestLanguage(c), () => ({
        provedores: PROVIDERS.map((x) => ({ ...x })),
        grupos: TOOL_GROUPS.map((x) => ({ ...x })),
      })),
    })
  })

  w.patch('/', async (c) => {
    exige(c, 'workspace.ajustes')
    const b = await body(
      c,
      z.object({
        nome: z.string().trim().min(1).max(80).optional(),
        ajustes: z
          .object({
            autonomia: wsPolicySchema,
            visibilidade: z.enum(['tudo', 'setores', 'proprio']),
            sso: ssoSchema,
            linguagem: z.enum(['simples', 'tecnica']),
            comoFizAberto: z.boolean(),
            networkExceptions: z
              .array(
                z
                  .string()
                  .max(260)
                  .transform((v, ctx) => {
                    const entry = networkException(v)
                    if (entry) return entry
                    ctx.addIssue({
                      code: 'custom',
                      message: 'use host or host:port, never a metadata address',
                    })
                    return z.NEVER
                  }),
              )
              .max(50)
              .transform((list) => [...new Set(list)]),
            cor: z
              .string()
              .regex(/^#[0-9a-fA-F]{6}$/)
              .transform((s) => s.toLowerCase())
              .nullable(),
            simbolo: z
              .string()
              .max(60)
              .refine(
                validWorkspaceSymbol,
                'pick a shape and a color from the list (the Broto is for people only)',
              )
              .nullable(),
            logo: z
              .string()
              .max(200_000, 'the logo must be smaller than 150 KB')
              .regex(/^data:image\/(png|jpeg|webp);base64,/, 'use a PNG, JPEG or WebP image')
              .nullable(),
            principalId: z.string().nullable(),
            maquinaPadraoId: z.string().nullable(),
            cerebroPadrao: z
              .object({
                provedor: z.enum(PROVIDER_IDS),
                modelo: z.string().min(1).max(120),
              })
              .nullable(),
            tetoMensal: z.number().positive().max(1_000_000).nullable(),
            permissoesTodos: z.array(z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]])),
            cerebro: z.object({
              tipos: z
                .array(
                  z.object({
                    id: z
                      .string()
                      .trim()
                      .min(1)
                      .max(40)
                      .regex(/^[a-z0-9-]+$/),
                    nome: z.string().trim().min(1).max(60),
                    descricao: z.string().max(200),
                    icone: z.string().max(30),
                    cor: z.string().max(20),
                    secoes: z
                      .array(
                        z.object({ titulo: z.string().trim().min(1).max(80), dica: z.string().max(200) }),
                      )
                      .max(20),
                    escrita: z.enum(['livre', 'revisao', 'pessoas']),
                    revisarDias: z.number().int().min(1).max(3650).nullable(),
                    modelo: z.string().max(40),
                  }),
                )
                .max(60),
              modelos: z.array(z.string().max(40)).max(20),
              nuncaGuardar: z.array(z.string().trim().min(1).max(80)).max(100),
              lerAntes: z.boolean(),
              escreverDepois: z.boolean(),
              orcamento: z.number().int().min(1000).max(40_000),
            }),
            limites: z.object({
              padrao: z.number().positive().max(1_000_000).nullable(),
              porCargo: z.record(z.string().max(60), z.number().positive().max(1_000_000).nullable()),
              porPessoa: z.record(z.string().max(60), z.number().positive().max(1_000_000).nullable()),
              noLimite: z.enum(['parar', 'avisar']),
              aviso80: z.boolean(),
            }),
            precos: z.record(
              z.string().min(1).max(120),
              z.object({ entrada: z.number().min(0).max(1000), saida: z.number().min(0).max(1000) }),
            ),
            fuso: z.string().refine((f) => {
              try {
                new Intl.DateTimeFormat('pt-BR', { timeZone: f })
                return true
              } catch {
                return false
              }
            }, 'invalid time zone'),
          })
          .partial()
          .optional(),
      }),
    )
    if (b.ajustes?.principalId) ofWs(db.agent(b.ajustes.principalId), c.get('workspace'))
    if (b.ajustes?.maquinaPadraoId) {
      exige(c, 'maquinas.gerenciar')
      ofWs(db.machine(b.ajustes.maquinaPadraoId), c.get('workspace'))
    }
    if (b.ajustes?.permissoesTodos) exige(c, 'cargos.gerenciar')
    const defaultRole = b.ajustes?.sso?.cargoPadrao
    if (
      defaultRole &&
      defaultRole !== c.get('workspace').ajustes.sso.cargoPadrao &&
      !mayGiveBaseRole(c.get('cargo'), defaultRole)
    )
      throw new RequestError(403, 'Only an owner or an admin can make admin the default role.')
    const login = b.ajustes?.sso
    if (
      login &&
      !mayChangeCompanyLogin(c.get('cargo')) &&
      changesCompanyLogin(c.get('workspace').ajustes.sso, login)
    )
      throw new RequestError(403, 'Only an owner or an admin can change the company login connection.')
    if (b.ajustes?.sso) {
      const ws = c.get('workspace')
      const { roles, departments } = newGroupAssignments(ws.ajustes.sso.grupos, b.ajustes.sso.grupos)
      if (roles.length || departments.length) exige(c, 'pessoas.gerenciar')
      const fromHere = db.teamRoles(ws.id)
      for (const id of roles) {
        const role = fromHere.find((x) => x.id === id)
        if (!role) throw new RequestError(404, 'Role not found.')
        if (role.permissoes.some((x) => !permissoes(c).has(x)))
          throw new RequestError(403, 'The role {role} grants things you cannot grant.', { role: role.nome })
      }
      const here = new Set(db.departments(ws.id).map((x) => x.id))
      if (departments.some((id) => !here.has(id))) throw new RequestError(404, 'Department not found.')
    }
    const before = c.get('workspace')
    const exceptionsBefore = before.ajustes.networkExceptions ?? []
    const exceptionsAfter = b.ajustes?.networkExceptions
    const added = exceptionsAfter?.filter((e) => !exceptionsBefore.includes(e)) ?? []
    const removed = exceptionsAfter ? exceptionsBefore.filter((e) => !exceptionsAfter.includes(e)) : []
    if (added.length && !ownsServer(db, c.get('pessoa').id))
      throw new RequestError(403, "Only this server's owner can open the internal network.")
    if (login && replacesLoginProvider(before.ajustes.sso, login)) {
      db.releaseSsoAccounts(before.id)
      db.register({
        workspaceId: before.id,
        tipo: 'sso.provider',
        atorTipo: 'person',
        atorId: c.get('pessoa').id,
        resumo: 'Changed the company login provider: existing accounts must connect again',
        dados: {},
      })
    }
    const ws = db.updateWorkspace(before.id, b)
    if (b.ajustes?.sso && ws) db.dropSsoDomains(ws.id, ws.ajustes.sso.dominios)
    const changed = Object.fromEntries(
      Object.entries(b.ajustes ?? {}).filter(
        ([k, v]) =>
          k !== 'sso' &&
          JSON.stringify(v) !== JSON.stringify(before.ajustes[k as keyof typeof before.ajustes]),
      ),
    )
    if (Object.keys(changed).length)
      registraMudancaDaTela(c, {
        alvoTipo: 'workspace',
        alvoId: before.id,
        alvoNome: before.nome,
        acao: 'alterar',
        antes: Object.fromEntries(
          Object.keys(changed).map((k) => [k, before.ajustes[k as keyof typeof before.ajustes]]),
        ),
        depois: changed,
      })
    if (b.ajustes?.limites || b.ajustes?.permissoesTodos)
      db.register({
        workspaceId: before.id,
        tipo: b.ajustes.limites ? 'workspace.limites' : 'workspace.permissoes',
        atorTipo: 'person',
        atorId: c.get('pessoa').id,
        resumo: b.ajustes.limites
          ? 'Changed the usage limits per person'
          : 'Changed what the whole team can do',
        dados: {},
      })
    if (added.length || removed.length)
      db.register({
        workspaceId: before.id,
        tipo: 'workspace.network',
        atorTipo: 'person',
        atorId: c.get('pessoa').id,
        resumo: 'Changed the internal network exceptions',
        dados: { added, removed },
      })
    if (b.ajustes?.permissoesTodos) avisa(before.id, { tipo: 'membros' })
    if (b.ajustes && 'cor' in b.ajustes && b.ajustes.cor !== (before.ajustes.cor ?? null))
      avisa(before.id, { tipo: 'workspace' })
    return c.json(ws)
  })

  w.get('/export', (c) => {
    exige(c, 'workspace.ajustes')
    const ws = c.get('workspace')
    const conversations = db.conversationsOf(ws.id, c.get('pessoa').id)
    const data = {
      formato: 'broto.chat/1',
      exportadoEm: new Date().toISOString(),
      workspace: ws,
      membros: db.members(ws.id),
      agentes: db.agents(ws.id, true).map((a) => ({ ...a, memorias: db.memories(a.id) })),
      conversas: conversations.map((cv) => ({ ...cv, mensagens: db.messages(cv.id, { limite: 100_000 }) })),
      tarefas: db.tasks(ws.id),
      rotinas: db.routines(ws.id).map(({ token: _, ...r }) => r),
      habilidades: db.skills(ws.id),
      wiki: db.pages(ws.id),
      entregas: db.deliveries(ws.id, 100_000),
      cofre: db.vault(ws.id),
      auditoria: db.events(ws.id, 100_000),
    }
    c.header('content-disposition', `attachment; filename="broto-${ws.nome.replace(/[^\w-]+/g, '-')}.json"`)
    return c.json(data)
  })

  w.delete('/', async (c) => {
    const ws = c.get('workspace')
    if (c.get('cargo') !== 'owner') throw new RequestError(403, 'Only an owner can delete the workspace.')
    const b = await body(c, z.object({ confirma: z.string() }))
    if (b.confirma.trim() !== ws.nome) throw new RequestError(400, 'Type the workspace name to confirm.')
    for (const e of db.runs(ws.id, { estados: ['queued', 'running', 'waiting'], limite: 500 }))
      motor.target(e.id)
    db.deleteWorkspace(ws.id)
    return c.json({ ok: true })
  })
}
