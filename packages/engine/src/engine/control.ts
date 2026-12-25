import {
  type Agent,
  type Approval,
  canAskAgain,
  type DecisionMethod,
  type DecisionPlace,
  type Delegation,
  HOLD_MIN_MS,
  type Id,
  OPEN_DELEGATION,
  type Part,
  type Run,
  type WorkspaceLanguage,
} from '@broto/types'
import { coreTranslator } from '../catalogs/core'
import type { Call, Result } from '../history'
import { askPerson } from '../tools'
import type { DelegationRequest, Output } from '../tools/common'
import { now } from './common'
import { MemoryEngine } from './memory'

const MAX_DEPTH = 4

const MAX_OPEN = 6

export class DecisionError extends Error {}

export type TeamState = 'ocioso' | 'trabalhando' | 'parando'

export interface TeamSituation {
  estado: TeamState
  abertas: number
  agentes: Id[]
}

export type StopResult =
  { confirmou: false; situacao: TeamSituation } | { confirmou: true; paradas: Id[]; situacao: TeamSituation }

export abstract class ControlEngine extends MemoryEngine {
  target(runId: Id, personId?: Id) {
    const e = this.db.getRun(runId)
    if (!e || ['ready', 'failed', 'stopped'].includes(e.estado)) return e
    this.emCurso.get(runId)?.abort()
    const stop = this.db.updateRun(runId, { estado: 'stopped' }) as Run
    for (const app of this.db.runApprovals(runId)) {
      if (app.estado === 'pending') this.db.decide(app.id, 'declined', app.agenteId)
    }
    for (const d of this.db.originDelegations(runId)) {
      if (!OPEN_DELEGATION.includes(d.estado)) continue
      const x = this.db.updateDelegation(d.id, { estado: 'canceled', erro: 'whoever asked stopped' })
      if (x) this.notify(e.workspaceId, { tipo: 'delegacao', delegacao: x })
      if (d.execucaoId) this.target(d.execucaoId)
    }
    this.closeDelegation(e, 'canceled', 'a person stopped the work')
    this.db.closeEvents(e.id, 'failed')
    this.state(e.workspaceId, e.agenteId, 'idle')
    this.notify(e.workspaceId, { tipo: 'execucao', execucao: stop })
    if (personId) this.stoppedLine(e, personId)
    return stop
  }

  stopDeparted() {
    const { events, runs } = this.db.departedWork()
    for (const id of events) this.db.discardEvent(id)
    for (const id of runs) this.target(id)
  }

  private stoppedLine(e: Run, personId: Id) {
    if (!e.conversaId) return
    const person = this.db.person(personId)
    const m = this.db.createMessage({
      conversaId: e.conversaId,
      threadId: e.threadId,
      autorTipo: 'system',
      autorId: null,
      texto: coreTranslator(person?.idioma).t('controle.parou', {
        pessoa: person?.nome ?? '',
        agente: this.db.agent(e.agenteId)?.nome ?? '',
      }),
      partes: [
        {
          tipo: 'stopped',
          runId: e.id,
          agentId: e.agenteId,
          personId,
          askerId: canAskAgain(e) ? e.pessoaId : null,
        },
      ],
      execucaoId: e.id,
    })
    this.notify(e.workspaceId, { tipo: 'mensagem', conversaId: e.conversaId, mensagem: m })
  }

  teamSituation(workspaceId: Id): TeamSituation {
    const openItems = this.db.runs(workspaceId, {
      estados: ['queued', 'running', 'waiting'],
      limite: 1000,
    })
    const agents = [...new Set(openItems.map((e) => e.agenteId))]
    const dropping = [...this.emCurso.keys()].some((id) => this.db.getRun(id)?.workspaceId === workspaceId)
    let state: TeamState = openItems.length ? 'trabalhando' : 'ocioso'
    if (this.parandoWs.has(workspaceId)) {
      if (dropping) state = 'parando'
      else this.parandoWs.delete(workspaceId)
    }
    return { estado: state, abertas: openItems.length, agentes: agents }
  }

  toEverything(workspaceId: Id, personId: Id, confirmed: boolean): StopResult {
    const before = this.teamSituation(workspaceId)
    if (!confirmed) return { confirmou: false, situacao: before }
    const stopped: Id[] = []
    if (before.abertas) this.parandoWs.add(workspaceId)
    for (const e of this.db.runs(workspaceId, {
      estados: ['queued', 'running', 'waiting'],
      limite: 1000,
    })) {
      const r = this.target(e.id, personId)
      if (r?.estado === 'stopped') stopped.push(e.id)
    }
    if (stopped.length) {
      this.db.register({
        workspaceId,
        tipo: 'time.parou',
        atorTipo: 'person',
        atorId: personId,
        resumo: coreTranslator(this.db.person(personId)?.idioma).plural('controle.parouTudo', stopped.length),
        dados: { execucoes: stopped, agentes: before.agentes },
      })
    }
    return { confirmou: true, paradas: stopped, situacao: this.teamSituation(workspaceId) }
  }

  decide(
    approvalId: Id,
    state: 'approved' | 'declined',
    personId: Id,
    where?: DecisionPlace,
    as: { metodo?: DecisionMethod; segurouMs?: number; versao?: string } = {},
  ) {
    const before = this.db.approval(approvalId)
    if (!before) return null
    if (before.estado !== 'pending') {
      this.ignoreDecision(before, state, personId, where, as, 'ja_resolvida')
      return null
    }
    if (as.versao != null && as.versao !== before.versao) {
      this.ignoreDecision(before, state, personId, where, as, 'versao_velha')
      return null
    }
    if (state === 'approved' && before.irreversivel) {
      const held =
        (as.metodo === 'hold' || as.metodo === 'hold_keyboard') && (as.segurouMs ?? 0) >= HOLD_MIN_MS
      if (!held && as.metodo !== 'two_step')
        throw new DecisionError(coreTranslator(this.db.person(personId)?.idioma).t('controle.naoVolta'))
    }
    const app = this.db.decide(approvalId, state, personId, where, as)
    if (!app) {
      const appNow = this.db.approval(approvalId)
      if (appNow) this.ignoreDecision(appNow, state, personId, where, as, 'ja_resolvida')
      return null
    }
    this.notify(app.workspaceId, { tipo: 'aprovacao', aprovacao: app })
    this.db.register({
      workspaceId: app.workspaceId,
      tipo: state === 'approved' ? 'aprovacao.aprovada' : 'aprovacao.recusada',
      atorTipo: 'person',
      atorId: personId,
      resumo: coreTranslator(this.db.person(personId)?.idioma).t(
        state === 'approved' ? 'controle.aprovou' : 'controle.recusou',
        { titulo: app.titulo },
      ),
      dados: {
        aprovacaoId: app.id,
        execucaoId: app.execucaoId,
        versao: app.versao ?? null,
        metodo: as.metodo ?? 'tap',
        onde: where ?? null,
        irreversivel: Boolean(app.irreversivel),
        ...(as.segurouMs != null ? { segurouMs: as.segurouMs } : {}),
      },
    })
    this.resumeReadyIf(app.execucaoId)
    this.wakeAlreadyIfStopped(app)
    return app
  }

  protected wakeAlreadyIfStopped(app: Approval) {
    const e = app.execucaoId ? this.db.getRun(app.execucaoId) : null
    if (!e || !['ready', 'failed', 'stopped'].includes(e.estado)) return
    const agent = this.db.agent(app.agenteId)
    if (!agent || agent.arquivado) return
    if (e.pessoaId && !this.db.member(app.workspaceId, e.pessoaId)) {
      this.db.register({
        workspaceId: app.workspaceId,
        tipo: 'aprovacao.sem_continuacao',
        atorTipo: 'system',
        atorId: null,
        resumo: coreTranslator(this.languageOf(agent)).t('controle.semContinuacao', { titulo: app.titulo }),
        dados: { aprovacaoId: app.id, execucaoId: e.id, pessoaId: e.pessoaId },
      })
      return
    }
    const who = app.decididaPor ? (this.db.person(app.decididaPor)?.nome ?? 'The person') : 'The person'
    const note = app.resposta && app.resposta !== 'feito' ? ` Note: ${app.resposta}` : ''
    const text =
      app.estado === 'approved'
        ? `${who} approved "${app.titulo}" after you stopped waiting.${note} Resume from where you stopped: check the current state (the screen, the page, what changed) and carry on with the work.`
        : `${who} declined "${app.titulo}" after you stopped waiting.${note} Do not repeat the action; if something is still missing, say what you need.`
    this.receive({
      workspaceId: app.workspaceId,
      agenteId: agent.id,
      tipo: 'message',
      chave: `decisao:${app.id}`,
      conversaId: e.conversaId,
      threadId: e.threadId,
      tarefaId: e.tarefaId,
      pessoaId: e.pessoaId,
      texto: text,
      titulo: `Resume: ${app.titulo}`.slice(0, 80),
      outsideOrigin: e.outsideOrigin,
    })
  }

  protected ignoreDecision(
    app: Approval,
    state: 'approved' | 'declined',
    personId: Id,
    where: DecisionPlace | undefined,
    as: { metodo?: DecisionMethod; versao?: string },
    reason: 'ja_resolvida' | 'versao_velha',
  ) {
    this.db.register({
      workspaceId: app.workspaceId,
      tipo: 'aprovacao.ignorada',
      atorTipo: 'person',
      atorId: personId,
      resumo:
        reason === 'versao_velha'
          ? coreTranslator(this.db.person(personId)?.idioma).t('controle.ignoradaMudou', {
              titulo: app.titulo,
            })
          : coreTranslator(this.db.person(personId)?.idioma).t('controle.ignoradaJa', {
              estado: app.estado,
              titulo: app.titulo,
            }),
      dados: {
        aprovacaoId: app.id,
        execucaoId: app.execucaoId,
        motivo: reason,
        tentou: state,
        estado: app.estado,
        versaoPedido: app.versao ?? null,
        versaoDecisao: as.versao ?? null,
        metodo: as.metodo ?? 'tap',
        onde: where ?? null,
      },
    })
  }

  protected delegate(e: Run, ofOf: Agent, callId: string, p: DelegationRequest, parts: Part[]): Output {
    const db = this.db
    const names = () =>
      db
        .agents(ofOf.workspaceId)
        .filter((a) => a.id !== ofOf.id && !a.arquivado)
        .map((a) => a.nome)
        .slice(0, 12)
        .join(', ')
    const target = db.agentByName(ofOf.workspaceId, p.agente.trim())
    if (!target) throw new Error(`there is no agent named ${p.agente}. Team agents: ${names()}`)
    if (target.id === ofOf.id) throw new Error('you cannot ask yourself')
    if (target.pausado) throw new Error(`${target.nome} is paused; ask another agent or a person`)
    if (!p.pedido.trim()) throw new Error('say what they should do')
    const previous = e.delegacaoId ? db.delegation(e.delegacaoId) : null
    const chain = [...(previous?.cadeia ?? []), ofOf.id]
    if (chain.includes(target.id))
      throw new Error(
        `${target.nome} is already waiting for you in this chain of requests; solve it with what you have or ask a person`,
      )
    const depth = previous ? previous.profundidade + 1 : 0
    if (depth >= MAX_DEPTH)
      throw new Error(
        `the chain of requests already went through ${MAX_DEPTH} agents; solve it with what you have or ask a person`,
      )
    const openItems = db.originDelegations(e.id).filter((d) => OPEN_DELEGATION.includes(d.estado))
    const key = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
    const equal = openItems.find((d) => d.paraAgenteId === target.id && key(d.pedido) === key(p.pedido))
    if (equal) return `I already asked ${target.nome} for this; the answer arrives when they finish.`
    if (openItems.length >= MAX_OPEN)
      throw new Error(
        `you already have ${openItems.length} requests without an answer; wait before asking for more`,
      )
    const minDeadline = Math.min(Math.max(Math.round(p.prazoMin) || 30, 2), 24 * 60)
    const d = db.createDelegation({
      workspaceId: ofOf.workspaceId,
      deAgenteId: ofOf.id,
      paraAgenteId: target.id,
      origemExecucaoId: e.id,
      chamadaId: callId,
      conversaId: e.conversaId,
      pedido: p.pedido.slice(0, 4000),
      contexto: p.contexto.slice(0, 6000),
      espera: p.esperar,
      profundidade: depth,
      cadeia: chain,
      prazoEm: now() + minDeadline * 60_000,
    })
    if (e.conversaId) db.addParticipant(e.conversaId, { tipo: 'agent', id: target.id })
    const request = [
      `${ofOf.nome} asked: ${d.pedido}`,
      d.contexto ? `\nWhat ${ofOf.nome} already knows:\n${d.contexto}` : '',
      p.formato ? `\nHow the answer should come back: ${p.formato.slice(0, 1000)}` : '',
      p.limites ? `\nOutside your work here: ${p.limites.slice(0, 1000)}` : '',
      p.esperar
        ? `\n${ofOf.nome} is waiting for your answer to continue. Reply with the complete result; if you cannot, say what is missing.`
        : '',
    ]
      .filter(Boolean)
      .join('\n')
    let workConversation = e.conversaId
    let workThread = e.threadId
    if (p.onde) {
      const name = p.onde.replace(/^#/, '').trim().toLowerCase()
      const channel = db.channels(ofOf.workspaceId).find((c) => c.nome.toLowerCase() === name && !c.arquivada)
      if (!channel) throw new Error(`there is no channel ${p.onde}`)
      db.addParticipant(channel.id, { tipo: 'agent', id: target.id })
      db.addParticipant(channel.id, { tipo: 'agent', id: ofOf.id })
      workConversation = channel.id
      workThread = null
    }
    const x = db.createRun({
      workspaceId: ofOf.workspaceId,
      agenteId: target.id,
      conversaId: workConversation,
      threadId: workThread,
      pessoaId: e.pessoaId,
      pedido: request,
      titulo: coreTranslator(this.timeLanguage(e.pessoaId, target)).t('controle.pedidoDe', {
        nome: ofOf.nome,
      }),
      outsideOrigin: e.outsideOrigin,
    })
    db.updateRun(x.id, { delegacaoId: d.id })
    const enabled = db.updateDelegation(d.id, { execucaoId: x.id }) as Delegation
    db.register({
      workspaceId: ofOf.workspaceId,
      tipo: 'agente.chamou',
      atorTipo: 'agent',
      atorId: ofOf.id,
      resumo: coreTranslator(this.languageOf(ofOf)).t('controle.chamou', {
        de: ofOf.nome,
        para: target.nome,
        pedido: d.pedido.slice(0, 80),
      }),
      dados: { para: target.id, execucaoId: x.id, delegacaoId: d.id },
    })
    this.notify(ofOf.workspaceId, { tipo: 'delegacao', delegacao: enabled })
    parts.push({ tipo: 'delegation', delegacaoId: d.id })
    this.enqueue(db.getRun(x.id) as Run)
    return p.esperar
      ? { texto: '', aguarda: d.id }
      : `${target.nome} will take care of it and reply in the conversation. You will not wait.`
  }

  protected responseOf(d: Delegation, c: Call): Result {
    const name = this.db.agent(d.paraAgenteId)?.nome ?? 'The other agent'
    const base = { chamadaId: c.id, nome: c.nome }
    if (d.estado === 'completed')
      return { ...base, conteudo: `Reply from ${name}:\n${d.resultado || '(replied without text)'}` }
    const because =
      d.estado === 'expired'
        ? `${name} did not reply in time`
        : d.estado === 'canceled'
          ? `the request to ${name} was canceled (${d.erro ?? 'no reason'})`
          : `${name} could not: ${d.erro ?? 'error without detail'}`
    return {
      ...base,
      conteudo: `${because}. Decide: try another way, ask another agent or tell the person what was missing.`,
      erro: true,
    }
  }

  protected waitingWho(ids: Id[], language?: WorkspaceLanguage) {
    const names = ids
      .map((id) => this.db.delegation(id))
      .map((d) => (d ? this.db.agent(d.paraAgenteId)?.nome : null))
      .filter(Boolean)
    const { t } = coreTranslator(language)
    return t('controle.esperando', {
      nomes: [...new Set(names)].join(', ') || t('controle.outroAgente'),
    })
  }

  protected resumeReadyIf(runId: Id) {
    const o = this.db.getRun(runId)
    if (!o || o.estado !== 'waiting') return
    if (this.db.runApprovals(runId).some((a) => a.estado === 'pending')) return
    if (this.db.originDelegations(runId).some((d) => d.espera && OPEN_DELEGATION.includes(d.estado))) return
    const rollback = this.db.resumeRun(runId)
    if (rollback) this.enqueue(rollback)
  }

  protected delegationMark(e: Run, state: 'working' | 'needs_info') {
    if (!e.delegacaoId) return
    const d = this.db.delegation(e.delegacaoId)
    if (!d || !OPEN_DELEGATION.includes(d.estado) || d.estado === state) return
    const x = this.db.updateDelegation(d.id, { estado: state })
    if (x) this.notify(e.workspaceId, { tipo: 'delegacao', delegacao: x })
  }

  protected closeDelegation(e: Run, state: 'completed' | 'failed' | 'canceled' | 'expired', text: string) {
    if (!e.delegacaoId) return
    const d = this.db.delegation(e.delegacaoId)
    if (!d || !OPEN_DELEGATION.includes(d.estado)) return
    const x = this.db.updateDelegation(
      d.id,
      state === 'completed'
        ? { estado: state, resultado: text.slice(0, 8000) }
        : { estado: state, erro: text.slice(0, 500) },
    )
    if (!x) return
    this.notify(e.workspaceId, { tipo: 'delegacao', delegacao: x })
    if (state !== 'completed')
      this.db.register({
        workspaceId: e.workspaceId,
        tipo: `delegacao.${state}`,
        atorTipo: 'agent',
        atorId: d.paraAgenteId,
        resumo: coreTranslator(this.timeLanguage(e.pessoaId, this.db.agent(d.deAgenteId))).t(
          'controle.delegacaoResumo',
          {
            de: this.db.agent(d.deAgenteId)?.nome ?? '?',
            para: this.db.agent(d.paraAgenteId)?.nome ?? '?',
            estado: state,
          },
        ),
        dados: { delegacaoId: d.id },
      })
    if (d.espera) this.resumeReadyIf(d.origemExecucaoId)
  }

  verifyDeadlines(t = now()) {
    for (const d of this.db.expiredDelegations(t)) {
      const min = Math.round((d.prazoEm - d.criadoEm) / 60_000)
      const x = this.db.updateDelegation(d.id, { estado: 'expired', erro: `no reply in ${min} min` })
      if (x) this.notify(d.workspaceId, { tipo: 'delegacao', delegacao: x })
      if (d.execucaoId) this.target(d.execucaoId)
      if (d.espera) this.resumeReadyIf(d.origemExecucaoId)
    }
    for (const app of this.db.pendingApprovals()) {
      const ws = this.db.workspace(app.workspaceId)
      const min = ws?.ajustes.autonomia.expiraEm
      if (!min || t - app.criadoEm < min * 60_000) continue
      if (askPerson(app.ferramenta)) continue
      this.expire(app.id, t)
    }
  }

  expire(approvalId: Id, t = now()) {
    const app = this.db.expireApproval(approvalId, t)
    if (!app) return null
    this.notify(app.workspaceId, { tipo: 'aprovacao', aprovacao: app })
    this.db.register({
      workspaceId: app.workspaceId,
      tipo: 'aprovacao.expirada',
      atorTipo: 'agent',
      atorId: app.agenteId,
      resumo: coreTranslator(this.timeLanguage(null, this.db.agent(app.agenteId))).t('controle.expirou', {
        titulo: app.titulo,
      }),
      dados: { aprovacaoId: app.id, execucaoId: app.execucaoId },
    })
    this.resumeReadyIf(app.execucaoId)
    return app
  }
}
