import type { Banco } from '@broto/db'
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
  manageAgent,
  type Notice,
  PERMISSIONS,
  type Permission,
  type PermissionContext,
  type Person,
  permissionsOf,
  type Run,
  scopeOf,
  visibleAgents,
  visibleDepartments,
  type Workspace,
} from '@broto/tipos'
import type { Context } from 'hono'
import { aprovacaoPara, entregaVisivel, execucaoPara } from '../avisoVisivel'
import { type ComQuem, doWs, ErroPedido, type Vars } from './pedido'

export function criaPermissoes({ db, avisa }: { db: Banco; avisa: (ws: Id, a: Notice) => void }) {
  const contextoDe = (ws: Workspace, pessoaId: Id): PermissionContext => {
    const m = db.membro(ws.id, pessoaId)
    return {
      cargo: m?.cargo ?? 'member',
      cargos: m?.cargos ?? [],
      todos: ws.ajustes.permissoesTodos,
      cargosTime: db.cargosTime(ws.id),
    }
  }
  const contexto = (c: ComQuem) => contextoDe(c.get('workspace'), c.get('pessoa').id)

  const leitorDe = (ws: Workspace, pessoaId: Id, perms: Set<Permission>) => {
    const conversas = new Map<Id, boolean | null>()
    const participa = (id: Id) => {
      if (!conversas.has(id)) {
        const conv = db.conversa(id)
        conversas.set(
          id,
          !conv || conv.workspaceId !== ws.id
            ? null
            : db.participantes(id).some((x) => x.tipo === 'person' && x.id === pessoaId),
        )
      }
      return conversas.get(id) ?? null
    }
    const setores = db.setores(ws.id)
    const decide = (agenteId: Id) => {
      const a = db.agente(agenteId)
      return a ? canApprove(pessoaId, a, setores, perms) : perms.has('agentes.aprovar')
    }
    return {
      participa,
      decide,
      execucao: (e: Run) => execucaoPara(e, participa),
      trabalho: (e: Run) => !e.conversaId || participa(e.conversaId) === true || decide(e.agenteId),
      aprovacao: (ap: Approval) => aprovacaoPara(ap, participa, decide),
    }
  }
  const leitor = (c: Context<{ Variables: Vars }>) =>
    leitorDe(c.get('workspace'), c.get('pessoa').id, permissoes(c))
  const conversaDaExecucao = (id: Id) => {
    const ex = db.execucao(id)
    return ex ? (ex.conversaId ?? null) : undefined
  }
  const entregasPara = (c: Context<{ Variables: Vars }>) => {
    const v = visao(c)
    const l = leitor(c)
    return (e: Delivery) => entregaVisivel(e, { ve: v.ve, decide: l.decide }, l.participa, conversaDaExecucao)
  }

  const permissoes = (c: Context<{ Variables: Vars }>) => permissionsOf(contexto(c))

  const visaoDe = (ws: Workspace, pessoaId: Id) => {
    const m = db.membro(ws.id, pessoaId)
    const q = {
      pessoaId,
      escopo: m?.escopo ?? null,
      setores: m?.setores ?? [],
      permissoes: permissionsOf(contextoDe(ws, pessoaId)),
    }
    const escopo = scopeOf(q, ws.ajustes.visibilidade)
    const setores = db.setores(ws.id)
    if (escopo === 'tudo') return { escopo, setores, agentes: db.agentes(ws.id), ve: (_id: Id) => true }
    const nasConversas = db.agentesDasConversasDe(ws.id, pessoaId)
    const agentes = visibleAgents(q, ws.ajustes.visibilidade, db.agentes(ws.id), setores, {
      principalId: ws.ajustes.principalId,
      nasConversas,
    })
    const ids = new Set(agentes.map((a) => a.id))
    return {
      escopo,
      setores: visibleDepartments(q, ws.ajustes.visibilidade, setores),
      agentes,
      ve: (id: Id) => ids.has(id),
    }
  }
  const visao = (c: Context<{ Variables: Vars }>) => visaoDe(c.get('workspace'), c.get('pessoa').id)
  const doEscopo = <T>(c: Context<{ Variables: Vars }>, lista: T[], agenteDe: (x: T) => Id | null) => {
    const v = visao(c)
    if (v.escopo === 'tudo') return lista
    return lista.filter((x) => {
      const id = agenteDe(x)
      return id === null || v.ve(id)
    })
  }
  const notasDoEscopo = <T extends { setorId: Id | null }>(c: Context<{ Variables: Vars }>, lista: T[]) => {
    const v = visao(c)
    if (v.escopo === 'tudo') return lista
    const meus = new Set(v.setores.map((s) => s.id))
    return lista.filter((n) => !n.setorId || meus.has(n.setorId))
  }
  const eventoNoEscopo = (c: Context<{ Variables: Vars }>) => {
    const v = visao(c)
    const eu = c.get('pessoa').id
    if (v.escopo === 'tudo') return (_e: BrotoEvent) => true
    return (e: BrotoEvent) => {
      if (e.atorTipo === 'person' && e.atorId === eu) return true
      if (e.atorTipo === 'agent' && e.atorId) return v.ve(e.atorId)
      const d = e.dados as Record<string, unknown>
      const ids = [d.agenteId, d.para, d.de].filter((x): x is string => typeof x === 'string')
      if (typeof d.execucaoId === 'string') {
        const x = db.execucao(d.execucaoId)
        if (x) ids.push(x.agenteId)
      }
      if (typeof d.rotinaId === 'string') {
        const r = db.rotina(d.rotinaId)
        if (r) ids.push(r.agenteId)
      }
      return ids.some((id) => v.ve(id))
    }
  }
  const registraMudancaDaTela = (
    c: Context<{ Variables: Vars }>,
    d: Pick<ManagementChange, 'alvoTipo' | 'alvoId' | 'alvoNome' | 'acao' | 'antes' | 'depois'>,
  ) => {
    const m = db.registraMudanca({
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
  const exige = (c: Context<{ Variables: Vars }>, p: Permission) => {
    if (!permissoes(c).has(p)) {
      const nome = PERMISSIONS.find((x) => x.id === p)?.titulo.toLowerCase() ?? p
      throw new ErroPedido(403, 'Your role does not allow you to {action}. Ask whoever manages the team.', {
        action: nome,
      })
    }
  }
  const exigeGerencia = (c: Context<{ Variables: Vars }>, a: Agent | null) => {
    if (!a) return
    if (!manageAgent(c.get('pessoa').id, a, permissoes(c)))
      throw new ErroPedido(403, 'Only whoever manages {agent} (or can edit any agent) can change this.', {
        agent: a.nome,
      })
  }
  const exigeNoCanal = (c: ComQuem, conv: Conversation, acao: ChannelAction) => {
    if (conv.tipo !== 'channel') return
    if (!canInChannel(acao, c.get('pessoa').id, contexto(c), conv.permissoes ?? []).pode) {
      const t = { enviar: 'send messages', chamar: 'call agents', gerenciar: 'change this channel' }[acao]
      throw new ErroPedido(403, 'You cannot {action} in #{channel}.', { action: t, channel: conv.nome })
    }
  }
  const exigeFalar = (c: ComQuem, a: Agent) => {
    if (!canSpeak(c.get('pessoa').id, a, contexto(c)))
      throw new ErroPedido(
        403,
        'You are not among the people who can talk to {agent}. Ask whoever manages it.',
        { agent: a.nome },
      )
  }
  const conversaVisivel = (c: { get: (k: 'workspace' | 'pessoa') => Workspace | Person }, id: Id) => {
    const ws = c.get('workspace') as Workspace
    const p = c.get('pessoa') as Person
    const conv = doWs(db.conversa(id), ws)
    if (!db.participantes(conv.id).some((x) => x.tipo === 'person' && x.id === p.id)) {
      throw new ErroPedido(404, 'Conversation not found.')
    }
    return conv
  }
  return {
    contextoDe,
    contexto,
    leitorDe,
    leitor,
    conversaDaExecucao,
    entregasPara,
    permissoes,
    visaoDe,
    visao,
    doEscopo,
    notasDoEscopo,
    eventoNoEscopo,
    registraMudancaDaTela,
    exige,
    exigeGerencia,
    exigeNoCanal,
    exigeFalar,
    conversaVisivel,
  }
}
