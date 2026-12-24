import {
  type Agent,
  ALL_PERMISSIONS,
  BROTO_COLORS,
  type Conversation,
  createCycle,
  type Department,
  type Id,
  limitOf,
  manageAgent,
  monthStart,
  PERMISSIONS,
  type Permission,
  PROVIDER_IDS,
  type TeamRole,
  usageSumByPerson,
  type Workspace,
} from '@broto/types'
import type { Context } from 'hono'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { tr } from '../http/language'
import { body, ofWs, RequestError, type Vars } from '../http/request'
import { policySchema, validateLocalOnly } from '../http/schemas'

export function teamRoutes({
  w,
  db,
  avisa,
  precoDe,
  donoDe,
  validaOrganizacao,
  permissoes,
  registraMudancaDaTela,
  exige,
  exigeNoCanal,
}: RouteContext) {
  const departmentSchema = z.object({
    nome: z.string().trim().min(1).max(40),
    cor: z.enum(BROTO_COLORS).default('violet'),
    responsavelId: z.string().nullable().optional(),
    substitutoId: z.string().nullable().optional(),
    supervisorId: z.string().nullable().optional(),
    autonomia: policySchema.optional(),
  })

  const requireDepartment = (c: Context<{ Variables: Vars }>, s: Department | null) => {
    if (permissoes(c).has('equipe.organizar')) return
    if (s && (s.responsavelId === c.get('pessoa').id || s.substitutoId === c.get('pessoa').id)) return
    exige(c, 'equipe.organizar')
  }

  const applySupervisor = (ws: Workspace, s: Department, before: Id | null) => {
    for (const a of db.agents(ws.id)) {
      if (a.setorId !== s.id) continue
      let replyTo = a.respondeA
      if (before && replyTo === before) replyTo = null
      if (s.supervisorId && a.id !== s.supervisorId && !createCycle(a.id, s.supervisorId, db.agents(ws.id)))
        replyTo = s.supervisorId
      if (replyTo !== a.respondeA) {
        const fresh = db.updateAgent(a.id, { respondeA: replyTo })
        if (fresh) avisa(ws.id, { tipo: 'agente', agente: fresh })
      }
    }
  }

  w.post('/departments', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'equipe.organizar')
    const b = await body(c, departmentSchema.extend({ agentes: z.array(z.string()).max(500).default([]) }))
    if (db.departments(ws.id).some((s) => s.nome.toLowerCase() === b.nome.toLowerCase()))
      throw new RequestError(409, 'The department {name} already exists.', { name: b.nome })
    const s = db.createDepartment(ws.id, {
      nome: b.nome,
      cor: b.cor,
      responsavelId: b.responsavelId ?? c.get('pessoa').id,
    })
    registraMudancaDaTela(c, {
      alvoTipo: 'setor',
      alvoId: s.id,
      alvoNome: s.nome,
      acao: 'criar',
      antes: null,
      depois: { nome: s.nome, cor: s.cor },
    })
    for (const id of b.agentes) {
      const a = db.agent(id)
      if (a?.workspaceId !== ws.id) continue
      const fresh = db.updateAgent(a.id, { setorId: s.id })
      if (fresh) avisa(ws.id, { tipo: 'agente', agente: fresh })
    }
    db.register({
      workspaceId: ws.id,
      tipo: 'setor.criado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Created the department ${s.nome}`,
      dados: { setorId: s.id },
    })
    avisa(ws.id, { tipo: 'setor', setor: s })
    return c.json(s, 201)
  })

  w.patch('/departments/:id', async (c) => {
    const ws = c.get('workspace')
    const s = ofWs(db.department(c.req.param('id')), ws)
    requireDepartment(c, s)
    const b = await body(c, departmentSchema.partial())
    if (b.autonomia) exige(c, 'autonomia.gerenciar')
    if (
      b.nome &&
      b.nome.toLowerCase() !== s.nome.toLowerCase() &&
      db.departments(ws.id).some((x) => x.nome.toLowerCase() === b.nome?.toLowerCase())
    )
      throw new RequestError(409, 'The department {name} already exists.', { name: b.nome })
    for (const k of ['responsavelId', 'substitutoId'] as const) {
      const id = b[k]
      if (id && !db.member(ws.id, id)) throw new RequestError(400, 'That person is not on the team.')
    }
    if (b.supervisorId) ofWs(db.agent(b.supervisorId), ws)
    const fresh = db.updateDepartment(s.id, b) as Department
    registraMudancaDaTela(c, {
      alvoTipo: 'setor',
      alvoId: s.id,
      alvoNome: s.nome,
      acao: 'alterar',
      antes: Object.fromEntries(Object.keys(b).map((k) => [k, s[k as keyof typeof b]])),
      depois: { ...b },
    })
    if (b.supervisorId !== undefined && b.supervisorId !== s.supervisorId)
      applySupervisor(ws, fresh, s.supervisorId)
    db.register({
      workspaceId: ws.id,
      tipo: 'setor.alterado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Changed ${Object.keys(b).join(', ')} of the department ${fresh.nome}`,
      dados: { setorId: s.id, antes: s },
    })
    avisa(ws.id, { tipo: 'setor', setor: fresh })
    return c.json(fresh)
  })

  w.post('/departments/order', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'equipe.organizar')
    const b = await body(c, z.object({ ids: z.array(z.string()).max(200) }))
    b.ids.forEach((id, i) => {
      const s = db.department(id)
      if (s?.workspaceId !== ws.id) return
      const fresh = db.updateDepartment(id, { ordem: i })
      if (fresh) avisa(ws.id, { tipo: 'setor', setor: fresh })
    })
    return c.json(db.departments(ws.id))
  })

  w.delete('/departments/:id', (c) => {
    const ws = c.get('workspace')
    const s = ofWs(db.department(c.req.param('id')), ws)
    exige(c, 'equipe.organizar')
    const dele = db.agents(ws.id).filter((a) => a.setorId === s.id)
    const departmentMembers = db
      .members(ws.id)
      .filter((x) => x.setores.includes(s.id))
      .map((x) => x.id)
    db.deleteDepartment(s.id)
    registraMudancaDaTela(c, {
      alvoTipo: 'setor',
      alvoId: s.id,
      alvoNome: s.nome,
      acao: 'apagar',
      antes: { setor: s, agentes: dele.map((a) => a.id), membros: departmentMembers },
      depois: { apagado: true },
    })
    for (const a of dele) {
      const fresh = db.agent(a.id)
      if (fresh) avisa(ws.id, { tipo: 'agente', agente: fresh })
    }
    db.register({
      workspaceId: ws.id,
      tipo: 'setor.apagado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Deleted the department ${s.nome}`,
      dados: { setor: s, agentes: dele.map((a) => a.id) },
    })
    avisa(ws.id, { tipo: 'setor', setor: s, removido: true })
    return c.json({ ok: true })
  })

  w.post('/agents/batch', async (c) => {
    const ws = c.get('workspace')
    const b = await body(
      c,
      z.object({
        itens: z
          .array(
            z.object({
              id: z.string(),
              setorId: z.string().nullable().optional(),
              responsavelId: z.string().nullable().optional(),
              respondeA: z.string().nullable().optional(),
              provedor: z.enum(PROVIDER_IDS).optional(),
              modelo: z.string().trim().min(1).max(120).optional(),
              pausado: z.boolean().optional(),
            }),
          )
          .min(1)
          .max(500),
      }),
    )
    const done: Agent[] = []
    const rejected: { id: Id; nome: string; motivo: string }[] = []
    const permissionSet = permissoes(c)
    for (const { id, ...m } of b.itens) {
      const a = db.agent(id)
      if (a?.workspaceId !== ws.id) continue
      if (!manageAgent(c.get('pessoa').id, a, permissionSet)) {
        rejected.push({ id, nome: a.nome, motivo: tr(c, 'only whoever manages it can change this') })
        continue
      }
      try {
        validaOrganizacao(ws, a, m)
        if (a.somenteLocal) validateLocalOnly(m.provedor ?? a.provedor, a.reserva)
      } catch (e) {
        rejected.push({ id, nome: a.nome, motivo: (e as Error).message })
        continue
      }
      const fresh = db.updateAgent(a.id, m) as Agent
      done.push(fresh)
      avisa(ws.id, { tipo: 'agente', agente: fresh })
    }
    if (done.length)
      db.register({
        workspaceId: ws.id,
        tipo: 'agente.lote',
        atorTipo: 'person',
        atorId: c.get('pessoa').id,
        resumo: `Changed ${done.length === 1 ? done[0]?.nome : `${done.length} agents`} in bulk`,
        dados: {
          agentes: done.map((a) => a.id),
          campos: [...new Set(b.itens.flatMap((i) => Object.keys(i)))],
        },
      })
    return c.json({ feitos: done, recusados: rejected })
  })

  const roleSchema = z.object({
    nome: z.string().trim().min(1).max(40),
    cor: z.enum(BROTO_COLORS).default('bleu'),
    descricao: z.string().max(200).default(''),
    permissoes: z.array(z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]])).default([]),
  })
  const requireGivePermissions = (
    c: Context<{ Variables: Vars }>,
    fresh: Permission[],
    before: Permission[] = [],
  ) => {
    const my = permissoes(c)
    const miss = fresh.filter((p) => !before.includes(p) && !my.has(p))
    if (miss.length) {
      const names = miss.map((p) => PERMISSIONS.find((x) => x.id === p)?.titulo.toLowerCase()).join(', ')
      throw new RequestError(403, 'You cannot grant what you do not have: {permissions}.', {
        permissions: names,
      })
    }
  }

  w.post('/roles', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'cargos.gerenciar')
    const b = await body(c, roleSchema)
    if (
      ['dono', 'owner', 'admin', 'membro', 'member', 'todos'].includes(b.nome.toLowerCase()) ||
      db.teamRoles(ws.id).some((x) => x.nome.toLowerCase() === b.nome.toLowerCase())
    )
      throw new RequestError(409, 'The role {name} already exists.', { name: b.nome })
    requireGivePermissions(c, b.permissoes)
    const ct = db.createTeamRole(ws.id, b)
    registraMudancaDaTela(c, {
      alvoTipo: 'cargo',
      alvoId: ct.id,
      alvoNome: ct.nome,
      acao: 'criar',
      antes: null,
      depois: { ...b },
    })
    db.register({
      workspaceId: ws.id,
      tipo: 'cargo.criado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Created the role ${ct.nome}`,
      dados: { cargoId: ct.id },
    })
    avisa(ws.id, { tipo: 'cargoTime', cargo: ct })
    return c.json(ct, 201)
  })

  w.patch('/roles/:id', async (c) => {
    const ws = c.get('workspace')
    const ct = ofWs(db.teamRole(c.req.param('id')), ws)
    exige(c, 'cargos.gerenciar')
    const b = await body(c, roleSchema.partial())
    if (
      b.nome &&
      b.nome.toLowerCase() !== ct.nome.toLowerCase() &&
      db.teamRoles(ws.id).some((x) => x.nome.toLowerCase() === b.nome?.toLowerCase())
    )
      throw new RequestError(409, 'The role {name} already exists.', { name: b.nome })
    if (b.permissoes) requireGivePermissions(c, b.permissoes, ct.permissoes)
    const fresh = db.updateTeamRole(ct.id, b) as TeamRole
    registraMudancaDaTela(c, {
      alvoTipo: 'cargo',
      alvoId: ct.id,
      alvoNome: ct.nome,
      acao: 'alterar',
      antes: Object.fromEntries(Object.keys(b).map((k) => [k, ct[k as keyof typeof b]])),
      depois: { ...b },
    })
    db.register({
      workspaceId: ws.id,
      tipo: 'cargo.alterado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Changed the role ${fresh.nome}`,
      dados: { cargoId: ct.id, antes: ct },
    })
    avisa(ws.id, { tipo: 'cargoTime', cargo: fresh })
    return c.json(fresh)
  })

  w.delete('/roles/:id', (c) => {
    const ws = c.get('workspace')
    const ct = ofWs(db.teamRole(c.req.param('id')), ws)
    exige(c, 'cargos.gerenciar')
    const tinham = db
      .members(ws.id)
      .filter((x) => x.cargos.includes(ct.id))
      .map((x) => x.id)
    db.deleteTeamRole(ws.id, ct.id)
    registraMudancaDaTela(c, {
      alvoTipo: 'cargo',
      alvoId: ct.id,
      alvoNome: ct.nome,
      acao: 'apagar',
      antes: { cargo: ct, membros: tinham },
      depois: { apagado: true },
    })
    db.register({
      workspaceId: ws.id,
      tipo: 'cargo.apagado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Deleted the role ${ct.nome}`,
      dados: { cargo: ct },
    })
    avisa(ws.id, { tipo: 'cargoTime', cargo: ct, removido: true })
    avisa(ws.id, { tipo: 'membros' })
    return c.json({ ok: true })
  })

  w.get('/team/map', (c) => {
    const ws = c.get('workspace')
    const channels = db
      .conversationsOf(ws.id, c.get('pessoa').id)
      .filter((x) => x.tipo === 'channel')
      .map((x) => ({
        id: x.id,
        nome: x.nome,
        agentes: db
          .participants(x.id)
          .filter((p) => p.tipo === 'agent')
          .map((p) => p.id),
      }))
    const ajudas = new Map<string, { de: Id; para: Id; vezes: number }>()
    for (const e of db.events(ws.id, 500, { tipo: 'agente.chamou', desde: Date.now() - 86_400_000 })) {
      const from = e.atorId
      const target = typeof e.dados.para === 'string' ? e.dados.para : null
      if (!from || !target) continue
      const k = `${from}>${target}`
      const current = ajudas.get(k) ?? { de: from, para: target, vezes: 0 }
      current.vezes++
      ajudas.set(k, current)
    }
    return c.json({ canais: channels, ajudas: [...ajudas.values()] })
  })

  w.post('/team/map/move', async (c) => {
    const ws = c.get('workspace')
    const b = await body(
      c,
      z.object({
        agenteId: z.string(),
        de: z.string().nullable().default(null),
        para: z.string().nullable(),
      }),
    )
    const a = ofWs(db.agent(b.agenteId), ws)
    const permissionSet = permissoes(c)
    if (!manageAgent(c.get('pessoa').id, a, permissionSet) && !permissionSet.has('canais.gerenciar'))
      throw new RequestError(403, 'Only whoever manages {agent} can change its channels.', { agent: a.nome })
    const from = b.de ? ofWs(db.conversation(b.de), ws) : null
    const target = b.para ? ofWs(db.conversation(b.para), ws) : null
    if (target) {
      exigeNoCanal(c, target, 'chamar')
      db.addParticipant(target.id, { tipo: 'agent', id: a.id })
    }
    if (from && from.id !== target?.id) db.removeParticipant(from.id, { tipo: 'agent', id: a.id })
    db.register({
      workspaceId: ws.id,
      tipo: 'agente.canal',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: target
        ? from
          ? `Moved ${a.nome} from #${from.nome} to #${target.nome}`
          : `Added ${a.nome} to #${target.nome}`
        : `Removed ${a.nome} from #${from?.nome ?? '?'}`,
      dados: { agenteId: a.id, de: from?.id ?? null, para: target?.id ?? null },
    })
    for (const x of [from, target])
      if (x) avisa(ws.id, { tipo: 'conversa', conversa: db.conversation(x.id) as Conversation })
    return c.json({ ok: true })
  })

  w.get('/team/usage', (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const days = Number(c.req.query('dias') ?? 0)
    const since = days > 0 ? Date.now() - Math.min(365, days) * 86_400_000 : monthStart()
    const all = permissoes(c).has('custos.ver')
    const members = db.members(ws.id)
    const agents = db.agents(ws.id, true)
    const somados = usageSumByPerson(db.runsSince(ws.id, since), precoDe(ws), donoDe)
    const currentMonth = usageSumByPerson(db.runsSince(ws.id, monthStart()), precoDe(ws), donoDe)
    const people = members
      .filter((m) => all || m.id === p.id)
      .map((m) => {
        const u = somados.find((x) => x.pessoaId === m.id)
        const limit = limitOf(m, ws.ajustes.limites)
        return {
          pessoaId: m.id,
          pedidos: u?.pedidos ?? 0,
          gasto: u?.gasto ?? 0,
          gastoMes: currentMonth.find((x) => x.pessoaId === m.id)?.gasto ?? 0,
          agentes: u?.agentes.slice(0, 5) ?? [],
          limite: limit.valor,
          origem: limit.origem,
          cuidaDe: agents.filter((a) => !a.arquivado && a.responsavelId === m.id).map((a) => a.id),
          criou: agents.filter((a) => a.criadoPor === m.id).length,
        }
      })
    const now = db
      .runs(ws.id, { estados: ['running', 'waiting', 'queued'], limite: 50 })
      .filter((e) => all || e.pessoaId === p.id)
      .map((e) => ({
        id: e.id,
        agenteId: e.agenteId,
        pessoaId: e.pessoaId,
        titulo: e.titulo,
        estado: e.estado,
        conversaId: e.conversaId,
        desde: e.criadoEm,
      }))
    return c.json({ desde: since, todos: all, pessoas: people, agora: now })
  })
}
