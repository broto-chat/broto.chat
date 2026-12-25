import {
  type Agent,
  type Conversation,
  describeError,
  type Id,
  type Routine,
  type Run,
  type Step,
  type Workspace,
} from '@broto/types'
import { next } from '@broto/types/cron'
import { coreTranslator } from '../catalogs/core'
import { leftTheTeam } from '../management/check'
import { envelope } from '../outsideContent'
import { now } from './common'
import { WatcherEngine } from './watchers'

export abstract class RoutineEngine extends WatcherEngine {
  direct(workspaceId: Id, personId: Id, agent: Agent): Conversation {
    const c = this.db.directWithAgent(workspaceId, personId, agent.id)
    if (c) return c
    const fresh = this.db.createConversation(
      workspaceId,
      'direct',
      agent.nome,
      [
        { tipo: 'person', id: personId },
        { tipo: 'agent', id: agent.id },
      ],
      { agenteId: agent.id },
    )
    this.notify(workspaceId, { tipo: 'conversa', conversa: fresh })
    return fresh
  }

  protected routineConversation(r: Routine, agent: Agent, ws: Workspace) {
    if (r.conversaId && (!r.limitedTo || this.db.participates(r.conversaId, r.limitedTo))) return r.conversaId
    const host =
      r.limitedTo ?? (leftTheTeam(this.db, ws.id, agent.responsavelId) ? null : agent.responsavelId)
    return host ? this.direct(ws.id, host, agent).id : null
  }

  private stopIfLeft(r: Routine, agent: Agent) {
    if (!leftTheTeam(this.db, r.workspaceId, r.limitedTo ?? agent.responsavelId)) return false
    this.db.stopRoutine(r.id)
    const current = this.db.routine(r.id)
    if (current) this.notify(r.workspaceId, { tipo: 'rotina', rotina: current })
    return true
  }

  fireRoutine(r: Routine, extra = '', key: string | null = null, external = false, title = r.nome) {
    const agent = this.db.agent(r.agenteId)
    const ws = this.db.workspace(r.workspaceId)
    if (!agent || !ws || agent.arquivado || agent.pausado || this.stopIfLeft(r, agent)) return null
    const { evento, novo } = this.receive({
      workspaceId: ws.id,
      agenteId: agent.id,
      tipo: external ? 'webhook' : 'routine',
      chave: key ? `webhook:${r.id}:${key}` : null,
      conversaId: this.routineConversation(r, agent, ws),
      rotinaId: r.id,
      pessoaId: r.limitedTo ?? agent.responsavelId,
      texto: extra
        ? `${r.instrucao}\n\nDados recebidos:\n${envelope('webhook', extra.slice(0, 8000))}`
        : r.instrucao,
      titulo: title,
      outsideOrigin: external && !r.trustedSource,
    })
    if (novo) {
      const current = this.db.updateRoutine(r.id, { ultimaEm: now(), ultimoEstado: 'queued' })
      if (current) this.notify(ws.id, { tipo: 'rotina', rotina: current })
    }
    return { evento, novo }
  }

  verifyRoutines(t = now()) {
    for (const r of this.db.expiredRoutines(t)) {
      const agent = this.db.agent(r.agenteId)
      const ws = this.db.workspace(r.workspaceId)
      if (!agent || !ws || agent.arquivado) {
        this.db.updateRoutine(r.id, { ativa: false })
        continue
      }
      if (this.stopIfLeft(r, agent)) continue
      const single = r.quando === 'once'
      let nextIn: number | null = null
      if (!single) {
        try {
          nextIn = next(r.quando, t, ws.ajustes.fuso)
        } catch {
          nextIn = null
        }
      }
      const end = single || nextIn === null ? { ativa: false } : {}
      if (agent.pausado) {
        this.db.updateRoutine(r.id, { proximaEm: nextIn, ...end })
        continue
      }
      if (!this.db.advanceRoutine(r.id, r.proximaEm, { proximaEm: nextIn, ultimaEm: t, ...end })) continue
      this.receive({
        workspaceId: ws.id,
        agenteId: agent.id,
        tipo: 'routine',
        chave: `timer:${r.id}:${r.proximaEm}`,
        conversaId: this.routineConversation(r, agent, ws),
        rotinaId: r.id,
        pessoaId: r.limitedTo ?? agent.responsavelId,
        texto: r.instrucao,
        titulo: r.nome,
      })
      const current = this.db.routine(r.id)
      if (current) this.notify(ws.id, { tipo: 'rotina', rotina: current })
    }
  }

  hit(t = now()) {
    this.db.renewLeases(this.workerId, [...this.emCurso.keys()], this.leaseMs)
    const fallen = this.db.runsWithoutOwner(t)
    if (this.db.recoverRuns(t) > 0) {
      for (const e of fallen) this.interruptedMark(e)
      this.enqueue()
    }
  }

  protected interruptedMark(e: Run) {
    const agent = this.db.agent(e.agenteId)
    const { t } = coreTranslator(this.timeLanguage(e.pessoaId, agent))
    this.db.register({
      workspaceId: e.workspaceId,
      tipo: 'execucao.interrompida',
      atorTipo: 'system',
      atorId: null,
      resumo: t('rotina.interrompida', { quem: agent ? ` (${agent.nome})` : '' }),
      dados: { execucaoId: e.id, agenteId: e.agenteId },
    })
    const texts = (['en', 'pt-BR'] as const).map((i) => coreTranslator(i).t('rotina.reiniciado'))
    const text = t('rotina.reiniciado')
    const alreadyNotified = e.passos.some((p) => texts.includes(p.texto))
    const step: Step = { texto: text, estado: 'esperando', em: now() }
    this.db.updateRun(e.id, { passos: [...e.passos, step] })
    if (agent && !alreadyNotified && !e.rotinaId && !e.segundoPlano && !this.withoutPerson(e))
      this.post(e, agent, text, [])
  }

  start(intervalMs: number) {
    this.hit()
    this.enqueue()
    this.batimento = setInterval(() => this.hit(), Math.max(1000, Math.floor(this.leaseMs / 3)))
    this.relogio = setInterval(() => {
      if (this.trava) return
      this.stopDeparted()
      this.verifyRoutines()
      this.verifyDeadlines()
      this.verifyWatchers().catch((error) =>
        this.log.error('watchers failed', { erro: describeError(error) }),
      )
      this.enqueue()
      this.curateMemories().catch((error) =>
        this.log.error('memory curation failed', { erro: describeError(error) }),
      )
    }, intervalMs)
    this.verifyRoutines()
    this.verifyDeadlines()
  }
}
