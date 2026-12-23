import type { Banco } from '@broto/db'
import {
  type AcaoCanal,
  type Agente,
  type Aprovacao,
  type Aviso,
  agentesVisiveis,
  type ContextoPermissao,
  type Conversa,
  type Entrega,
  type Evento,
  type Execucao,
  escopoDe,
  gerenciaAgente,
  type Id,
  type Mudanca,
  PERMISSOES,
  type Permissao,
  type Pessoa,
  permissoesDe,
  podeAprovar,
  podeFalar,
  podeNoCanal,
  setoresVisiveis,
  type Workspace,
} from '@broto/tipos'
import type { Context } from 'hono'
import { aprovacaoPara, entregaVisivel, execucaoPara } from '../avisoVisivel'
import { type ComQuem, doWs, ErroPedido, type Vars } from './pedido'

export function criaPermissoes({ db, avisa }: { db: Banco; avisa: (ws: Id, a: Aviso) => void }) {
  const contextoDe = (ws: Workspace, pessoaId: Id): ContextoPermissao => {
    const m = db.membro(ws.id, pessoaId)
    return {
      cargo: m?.cargo ?? 'member',
      cargos: m?.cargos ?? [],
      todos: ws.ajustes.permissoesTodos,
      cargosTime: db.cargosTime(ws.id),
    }
  }
  const contexto = (c: ComQuem) => contextoDe(c.get('workspace'), c.get('pessoa').id)

  const leitorDe = (ws: Workspace, pessoaId: Id, perms: Set<Permissao>) => {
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
      return a ? podeAprovar(pessoaId, a, setores, perms) : perms.has('agentes.aprovar')
    }
    return {
      participa,
      decide,
      execucao: (e: Execucao) => execucaoPara(e, participa),
      trabalho: (e: Execucao) => !e.conversaId || participa(e.conversaId) === true || decide(e.agenteId),
      aprovacao: (ap: Aprovacao) => aprovacaoPara(ap, participa, decide),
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
    return (e: Entrega) => entregaVisivel(e, { ve: v.ve, decide: l.decide }, l.participa, conversaDaExecucao)
  }

  const permissoes = (c: Context<{ Variables: Vars }>) => permissoesDe(contexto(c))

  const visaoDe = (ws: Workspace, pessoaId: Id) => {
    const m = db.membro(ws.id, pessoaId)
    const q = {
      pessoaId,
      escopo: m?.escopo ?? null,
      setores: m?.setores ?? [],
      permissoes: permissoesDe(contextoDe(ws, pessoaId)),
    }
    const escopo = escopoDe(q, ws.ajustes.visibilidade)
    const setores = db.setores(ws.id)
    if (escopo === 'tudo') return { escopo, setores, agentes: db.agentes(ws.id), ve: (_id: Id) => true }
    const nasConversas = db.agentesDasConversasDe(ws.id, pessoaId)
    const agentes = agentesVisiveis(q, ws.ajustes.visibilidade, db.agentes(ws.id), setores, {
      principalId: ws.ajustes.principalId,
      nasConversas,
    })
    const ids = new Set(agentes.map((a) => a.id))
    return {
      escopo,
      setores: setoresVisiveis(q, ws.ajustes.visibilidade, setores),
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
    if (v.escopo === 'tudo') return (_e: Evento) => true
    return (e: Evento) => {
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
    d: Pick<Mudanca, 'alvoTipo' | 'alvoId' | 'alvoNome' | 'acao' | 'antes' | 'depois'>,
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
  const exige = (c: Context<{ Variables: Vars }>, p: Permissao) => {
    if (!permissoes(c).has(p)) {
      const nome = PERMISSOES.find((x) => x.id === p)?.titulo.toLowerCase() ?? p
      throw new ErroPedido(403, 'Your role does not allow you to {action}. Ask whoever manages the team.', {
        action: nome,
      })
    }
  }
  const exigeGerencia = (c: Context<{ Variables: Vars }>, a: Agente | null) => {
    if (!a) return
    if (!gerenciaAgente(c.get('pessoa').id, a, permissoes(c)))
      throw new ErroPedido(403, 'Only whoever manages {agent} (or can edit any agent) can change this.', {
        agent: a.nome,
      })
  }
  const exigeNoCanal = (c: ComQuem, conv: Conversa, acao: AcaoCanal) => {
    if (conv.tipo !== 'channel') return
    if (!podeNoCanal(acao, c.get('pessoa').id, contexto(c), conv.permissoes ?? []).pode) {
      const t = { enviar: 'send messages', chamar: 'call agents', gerenciar: 'change this channel' }[acao]
      throw new ErroPedido(403, 'You cannot {action} in #{channel}.', { action: t, channel: conv.nome })
    }
  }
  const exigeFalar = (c: ComQuem, a: Agente) => {
    if (!podeFalar(c.get('pessoa').id, a, contexto(c)))
      throw new ErroPedido(
        403,
        'You are not among the people who can talk to {agent}. Ask whoever manages it.',
        { agent: a.nome },
      )
  }
  const conversaVisivel = (c: { get: (k: 'workspace' | 'pessoa') => Workspace | Pessoa }, id: Id) => {
    const ws = c.get('workspace') as Workspace
    const p = c.get('pessoa') as Pessoa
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
