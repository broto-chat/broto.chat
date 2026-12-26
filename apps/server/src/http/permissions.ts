import type { Db } from '@broto/db'
import { teachesManager } from '@broto/engine'
import {
  type Agent,
  type Approval,
  type BrotoEvent,
  type ChannelAction,
  type Conversation,
  canApprove,
  canInChannel,
  canSpeak,
  type Delivery,
  type Id,
  type ManagementChange,
  maintainsItem,
  manageAgent,
  type Notice,
  type Permission,
  type PermissionContext,
  type Person,
  permissionsOf,
  type Run,
  scopeOf,
  visibleAgents,
  visibleDepartments,
  type Workspace,
} from '@broto/types'
import type { Context } from 'hono'
import { approvalFor, runFor, visibleDelivery } from '../visibleNotice'
import { PERMISSION_ACTIONS } from './permissionActions'
import { ofWs, RequestError, type Vars, type WithWho } from './request'

export function createPermissions({ db, avisa }: { db: Db; avisa: (ws: Id, a: Notice) => void }) {
  const contextOf = (ws: Workspace, personId: Id): PermissionContext => {
    const m = db.member(ws.id, personId)
    return {
      cargo: m?.cargo ?? 'member',
      cargos: m?.cargos ?? [],
      todos: ws.ajustes.permissoesTodos,
      cargosTime: db.teamRoles(ws.id),
    }
  }
  const context = (c: WithWho) => contextOf(c.get('workspace'), c.get('pessoa').id)

  const readerOf = (ws: Workspace, personId: Id, permissionSet: Set<Permission>) => {
    const conversations = new Map<Id, boolean | null>()
    const participa = (id: Id) => {
      if (!conversations.has(id)) {
        const conversation = db.conversation(id)
        conversations.set(
          id,
          !conversation || conversation.workspaceId !== ws.id
            ? null
            : db.participants(id).some((x) => x.tipo === 'person' && x.id === personId),
        )
      }
      return conversations.get(id) ?? null
    }
    const departments = db.departments(ws.id)
    const decide = (agentId: Id) => {
      const a = db.agent(agentId)
      return a ? canApprove(personId, a, departments, permissionSet) : permissionSet.has('agentes.aprovar')
    }
    return {
      participa,
      decide,
      execucao: (e: Run) => runFor(e, participa),
      trabalho: (e: Run) => !e.conversaId || participa(e.conversaId) === true || decide(e.agenteId),
      aprovacao: (approval: Approval) => approvalFor(approval, participa, decide),
    }
  }
  const reader = (c: Context<{ Variables: Vars }>) =>
    readerOf(c.get('workspace'), c.get('pessoa').id, permissions(c))
  const runConversation = (id: Id) => {
    const ex = db.getRun(id)
    return ex ? (ex.conversaId ?? null) : undefined
  }
  const deliveriesFor = (c: Context<{ Variables: Vars }>) => {
    const v = view(c)
    const l = reader(c)
    return (e: Delivery) => visibleDelivery(e, { ve: v.ve, decide: l.decide }, l.participa, runConversation)
  }

  const permissions = (c: Context<{ Variables: Vars }>) => permissionsOf(context(c))

  const viewOf = (ws: Workspace, personId: Id) => {
    const m = db.member(ws.id, personId)
    const q = {
      pessoaId: personId,
      escopo: m?.escopo ?? null,
      setores: m?.setores ?? [],
      permissoes: permissionsOf(contextOf(ws, personId)),
    }
    const scope = scopeOf(q, ws.ajustes.visibilidade)
    const departments = db.departments(ws.id)
    if (scope === 'tudo')
      return { escopo: scope, setores: departments, agentes: db.agents(ws.id), ve: (_id: Id) => true }
    const inConversations = db.conversationAgentsOf(ws.id, personId)
    const agents = visibleAgents(q, ws.ajustes.visibilidade, db.agents(ws.id), departments, {
      principalId: ws.ajustes.principalId,
      nasConversas: inConversations,
    })
    const ids = new Set(agents.map((a) => a.id))
    return {
      escopo: scope,
      setores: visibleDepartments(q, ws.ajustes.visibilidade, departments),
      agentes: agents,
      ve: (id: Id) => ids.has(id),
    }
  }
  const view = (c: Context<{ Variables: Vars }>) => viewOf(c.get('workspace'), c.get('pessoa').id)
  const ofScope = <T>(c: Context<{ Variables: Vars }>, list: T[], agentOf: (x: T) => Id | null) => {
    const v = view(c)
    if (v.escopo === 'tudo') return list
    return list.filter((x) => {
      const id = agentOf(x)
      return id === null || v.ve(id)
    })
  }
  const scopeNotes = <T extends { setorId: Id | null }>(c: Context<{ Variables: Vars }>, list: T[]) => {
    const v = view(c)
    if (v.escopo === 'tudo') return list
    const my = new Set(v.setores.map((s) => s.id))
    return list.filter((n) => !n.setorId || my.has(n.setorId))
  }
  const scopeEvent = (c: Context<{ Variables: Vars }>) => {
    const v = view(c)
    const eu = c.get('pessoa').id
    if (v.escopo === 'tudo') return (_e: BrotoEvent) => true
    return (e: BrotoEvent) => {
      if (e.atorTipo === 'person' && e.atorId === eu) return true
      if (e.atorTipo === 'agent' && e.atorId) return v.ve(e.atorId)
      const d = e.dados as Record<string, unknown>
      const ids = [d.agenteId, d.para, d.de].filter((x): x is string => typeof x === 'string')
      if (typeof d.execucaoId === 'string') {
        const x = db.getRun(d.execucaoId)
        if (x) ids.push(x.agenteId)
      }
      if (typeof d.rotinaId === 'string') {
        const r = db.routine(d.rotinaId)
        if (r) ids.push(r.agenteId)
      }
      return ids.some((id) => v.ve(id))
    }
  }
  const registerScreenChange = (
    c: Context<{ Variables: Vars }>,
    d: Pick<ManagementChange, 'alvoTipo' | 'alvoId' | 'alvoNome' | 'acao' | 'antes' | 'depois'>,
  ) => {
    const m = db.registerChange({
      ...d,
      workspaceId: c.get('workspace').id,
      autorTipo: 'person',
      autorId: c.get('pessoa').id,
      emNomeDe: c.get('pessoa').id,
      execucaoId: null,
      propostaId: null,
      motivo: '',
    })
    avisa(m.workspaceId, { tipo: 'mudanca', mudanca: m })
  }
  const demand = (c: Context<{ Variables: Vars }>, p: Permission) => {
    if (!permissions(c).has(p)) {
      throw new RequestError(403, 'Your role does not allow you to {action}. Ask whoever manages the team.', {
        action: PERMISSION_ACTIONS[p],
      })
    }
  }
  const requireManage = (c: Context<{ Variables: Vars }>, a: Agent | null) => {
    if (!a) return
    if (!manageAgent(c.get('pessoa').id, a, permissions(c)))
      throw new RequestError(403, 'Only whoever manages {agent} (or can edit any agent) can change this.', {
        agent: a.nome,
      })
  }
  const requireMaintain = (c: Context<{ Variables: Vars }>, item: { createdBy?: Id }, a: Agent) => {
    if (!maintainsItem(c.get('pessoa').id, item, a, permissions(c)))
      throw new RequestError(403, 'Only whoever created this or looks after {agent} can change it.', {
        agent: a.nome,
      })
  }
  const requireUsableAgent = (c: Context<{ Variables: Vars }>, agentId: Id) => {
    demand(c, 'rotinas.criar')
    const agent = ofWs(db.agent(agentId), c.get('workspace'))
    if (!view(c).ve(agent.id)) throw new RequestError(404, 'Not found.')
    requireSpeak(c, agent)
    if (teachesManager(db, c.get('workspace'), agent.id)) demand(c, 'workspace.ajustes')
    return agent
  }
  const requireChangeableRoutine = (c: Context<{ Variables: Vars }>, routineId: Id) => {
    const routine = ofWs(db.routine(routineId), c.get('workspace'))
    requireMaintain(c, routine, requireUsableAgent(c, routine.agenteId))
    if (routine.stoppedAt) demand(c, 'workspace.ajustes')
    return routine
  }
  const requireInChannel = (c: WithWho, conversation: Conversation, action: ChannelAction) => {
    if (conversation.tipo !== 'channel') return
    if (!canInChannel(action, c.get('pessoa').id, context(c), conversation.permissoes ?? []).pode) {
      const t = { enviar: 'send messages', chamar: 'call agents', gerenciar: 'change this channel' }[action]
      throw new RequestError(403, 'You cannot {action} in #{channel}.', {
        action: t,
        channel: conversation.nome,
      })
    }
  }
  const requireSpeak = (c: WithWho, a: Agent) => {
    if (!canSpeak(c.get('pessoa').id, a, context(c)))
      throw new RequestError(
        403,
        'You are not among the people who can talk to {agent}. Ask whoever manages it.',
        { agent: a.nome },
      )
  }
  const mayWake = (c: WithWho, conversation: Conversation, a: Agent) => {
    const personId = c.get('pessoa').id
    const ctx = context(c)
    if (!canSpeak(personId, a, ctx)) return false
    if (conversation.tipo !== 'channel') return true
    return canInChannel('chamar', personId, ctx, conversation.permissoes ?? []).pode
  }
  const visibleConversation = (c: { get: (k: 'workspace' | 'pessoa') => Workspace | Person }, id: Id) => {
    const ws = c.get('workspace') as Workspace
    const p = c.get('pessoa') as Person
    const conversation = ofWs(db.conversation(id), ws)
    if (!db.participants(conversation.id).some((x) => x.tipo === 'person' && x.id === p.id)) {
      throw new RequestError(404, 'Conversation not found.')
    }
    return conversation
  }
  return {
    contextoDe: contextOf,
    contexto: context,
    leitorDe: readerOf,
    leitor: reader,
    conversaDaExecucao: runConversation,
    entregasPara: deliveriesFor,
    permissoes: permissions,
    visaoDe: viewOf,
    visao: view,
    doEscopo: ofScope,
    notasDoEscopo: scopeNotes,
    eventoNoEscopo: scopeEvent,
    registraMudancaDaTela: registerScreenChange,
    exige: demand,
    exigeGerencia: requireManage,
    requireMaintain,
    requireUsableAgent,
    requireChangeableRoutine,
    exigeNoCanal: requireInChannel,
    exigeFalar: requireSpeak,
    podeAcordar: mayWake,
    conversaVisivel: visibleConversation,
  }
}
