import {
  aplicaItem,
  confereDesfazer,
  confereItem,
  desfaz,
  type GanchosGestao,
  permissaoParaDesfazer,
} from '@broto/engine'
import {
  type Id,
  type ManagementItem,
  type Notice,
  type Proposal,
  TEAM_MODELS,
  teamItems,
  type Workspace,
} from '@broto/types'
import { z } from 'zod'
import { Failure } from '../failure'
import type { RouteContext } from '../http/context'
import { body, RequestError } from '../http/request'
import { visibleChange } from '../visibleNotice'

export function changesRoutes({
  w,
  db,
  avisa,
  ganchosGestao,
  permissoes,
  visao,
  doEscopo,
  exige,
  exigeGerencia,
  requireChangeableRoutine,
}: RouteContext) {
  const applyItems = (
    ws: Workspace,
    items: ManagementItem[],
    author: Parameters<typeof aplicaItem>[3],
    before?: () => void,
  ) => {
    const notices: Notice[] = []
    const after: (() => void)[] = []
    const postponed: GanchosGestao = {
      convidou: (...x) => after.push(() => ganchosGestao.convidou?.(...x)),
      conexaoMudou: (...x) => after.push(() => ganchosGestao.conexaoMudou?.(...x)),
      conexaoApagada: (...x) => after.push(() => ganchosGestao.conexaoApagada?.(...x)),
      maquinaApagada: (...x) => after.push(() => ganchosGestao.maquinaApagada?.(...x)),
    }
    try {
      db.transaction(() => {
        before?.()
        for (const item of items) {
          const current = db.workspace(ws.id) as Workspace
          confereItem(db, current, item, author.emNomeDe)
          aplicaItem(db, current, item, author, (a) => notices.push(a), postponed)
        }
      })
    } catch (error) {
      throw new RequestError(409, 'Could not apply: {reason}.', { reason: error as Error })
    }
    for (const f of after) f()
    for (const a of notices) avisa(ws.id, a)
  }

  const teamSchema = z.object({
    department: z.string().trim().min(1).max(40),
    members: z
      .array(
        z.object({
          template: z.string(),
          name: z.string().trim().min(1).max(40),
          role: z.string().trim().max(120).optional(),
        }),
      )
      .min(1)
      .max(10),
  })

  w.get('/team-templates', (c) => {
    exige(c, 'equipe.organizar')
    exige(c, 'agentes.criar')
    return c.json({ names: db.agents(c.get('workspace').id).map((a) => a.nome) })
  })

  w.post('/team-templates/:id', async (c) => {
    exige(c, 'equipe.organizar')
    exige(c, 'agentes.criar')
    const ws = c.get('workspace')
    const template = TEAM_MODELS.find((m) => m.id === c.req.param('id'))
    if (!template) throw new RequestError(404, 'Template not found.')
    const d = await body(c, teamSchema)
    const department = db.departments(ws.id).find((s) => s.nome.toLowerCase() === d.department.toLowerCase())
    const taken = d.members.find((m) => db.agentByName(ws.id, m.name))
    if (taken) throw new RequestError(409, 'An agent named {name} already exists.', { name: taken.name })
    const person = c.get('pessoa')
    let items: ManagementItem[]
    try {
      items = teamItems(
        template,
        { nome: department?.nome ?? d.department, exists: Boolean(department) },
        d.members.map((m) => ({ modelo: m.template, nome: m.name, funcao: m.role })),
      )
    } catch (error) {
      throw new RequestError(400, '{reason}.', { reason: error as Error })
    }
    try {
      for (const item of items) confereItem(db, ws, item, person.id)
    } catch (error) {
      throw new RequestError(403, 'Cannot apply: {reason}.', { reason: error as Error })
    }
    applyItems(ws, items, {
      tipo: 'person',
      id: person.id,
      emNomeDe: person.id,
      propostaId: null,
      motivo: template.titulo,
    })
    return c.json({ names: d.members.map((m) => m.name) }, 201)
  })

  w.get('/changes', (c) => {
    const ws = c.get('workspace')
    const target = c.req.query('alvo')
    const list = db.changes(ws.id, {
      ...(target ? { alvoId: target } : {}),
      limite: Number(c.req.query('limite')) || 150,
    })
    const viewer = {
      pessoaId: c.get('pessoa').id,
      auditoria: permissoes(c).has('auditoria.ver'),
      ve: visao(c).ve,
      routineAgent: (id: Id) => db.routine(id)?.agenteId ?? null,
    }
    return c.json(list.filter((m) => visibleChange(m, viewer)))
  })

  w.post('/changes/:id/undo', (c) => {
    const ws = c.get('workspace')
    const m = db.change(c.req.param('id'))
    if (!m || m.workspaceId !== ws.id) throw new RequestError(404, 'Change not found.')
    if (m.alvoTipo === 'agente' && m.acao === 'criar') exigeGerencia(c, db.agent(m.alvoId))
    else {
      const needs = permissaoParaDesfazer(m)
      const handles = m.alvoTipo === 'agente' && db.agent(m.alvoId)?.responsavelId === c.get('pessoa').id
      if (!permissoes(c).has(needs) && !handles) exige(c, needs)
    }
    if (m.antes && 'autonomia' in m.antes) exige(c, 'autonomia.gerenciar')
    if (m.alvoTipo === 'rotina' && db.routine(m.alvoId)) requireChangeableRoutine(c, m.alvoId)
    try {
      confereDesfazer(db, ws, m, c.get('pessoa').id)
    } catch (error) {
      throw new RequestError(403, '{reason}.', { reason: error as Error })
    }
    try {
      return c.json(desfaz(db, m.id, c.get('pessoa').id, (a) => avisa(ws.id, a), ganchosGestao))
    } catch (error) {
      throw new RequestError(409, '{reason}.', { reason: error as Error })
    }
  })

  w.get('/proposals', (c) => {
    const ws = c.get('workspace')
    const state = c.req.query('estado') as Proposal['estado'] | undefined
    return c.json(doEscopo(c, db.proposals(ws.id, state), (p) => p.agenteId))
  })

  w.post('/proposals/:id/apply', (c) => {
    const ws = c.get('workspace')
    const p = db.proposal(c.req.param('id'))
    if (!p || p.workspaceId !== ws.id) throw new RequestError(404, 'Proposal not found.')
    if (p.estado !== 'open') throw new RequestError(409, 'This proposal has already been decided.')
    const person = c.get('pessoa')
    try {
      for (const item of p.itens) confereItem(db, ws, item, person.id)
    } catch (error) {
      throw new RequestError(403, 'Cannot apply: {reason}.', { reason: error as Error })
    }
    applyItems(
      ws,
      p.itens,
      { tipo: 'person', id: person.id, emNomeDe: person.id, propostaId: p.id, motivo: p.titulo },
      () => {
        if (!db.decideProposal(p.id, 'applied', person.id))
          throw new Failure('this proposal has already been decided')
      },
    )
    const x = db.proposal(p.id) as Proposal
    avisa(ws.id, { tipo: 'proposta', proposta: x })
    return c.json(x)
  })

  w.post('/proposals/:id/reject', (c) => {
    const ws = c.get('workspace')
    const p = db.proposal(c.req.param('id'))
    if (!p || p.workspaceId !== ws.id) throw new RequestError(404, 'Proposal not found.')
    if (!db.decideProposal(p.id, 'declined', c.get('pessoa').id))
      throw new RequestError(409, 'This proposal has already been decided.')
    db.register({
      workspaceId: ws.id,
      tipo: 'gestao.proposta_recusada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Declined the proposal: ${p.titulo}`,
      dados: { propostaId: p.id },
    })
    const x = db.proposal(p.id) as Proposal
    avisa(ws.id, { tipo: 'proposta', proposta: x })
    return c.json(x)
  })
}
