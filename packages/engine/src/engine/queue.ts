import {
  describeError,
  effectiveAccess,
  englishTool,
  type Id,
  type InputEventRecord,
  type Run,
} from '@broto/types'
import { coreTranslator } from '../catalogs/core'
import { englishTurns, type Turn } from '../history'
import { type RunSkill, runSkill, SkillError } from '../runSkill'
import { available } from '../tools'
import { OF_MACHINE } from '../tools/common'
import { now, runFields } from './common'
import { EngineRun } from './exec'

export abstract class QueueEngine extends EngineRun {
  consumeEvents(t = now()) {
    const created: Run[] = []
    this.db.transaction(() => {
      const ready = this.db.readyEvents(t)
      if (!ready.length) return
      const busy = this.db.busyAgents()
      const batches = new Map<string, InputEventRecord[]>()
      for (const ev of ready) {
        if (busy.has(ev.agenteId)) continue
        const k = [
          ev.agenteId,
          ev.tipo,
          ev.conversaId,
          ev.threadId,
          ev.tarefaId,
          ev.rotinaId,
          ev.outsideOrigin,
          ev.pessoaId,
          ev.chave?.startsWith('decisao:'),
        ].join('|')
        batches.set(k, [...(batches.get(k) ?? []), ev])
      }
      const used = new Set<Id>()
      for (const batch of batches.values()) {
        const p = batch[0] as InputEventRecord
        if (used.has(p.agenteId)) continue
        const agent = this.db.agent(p.agenteId)
        if (!agent || agent.arquivado) {
          for (const ev of batch) this.db.discardEvent(ev.id)
          continue
        }
        if (p.tipo === 'webhook') {
          const n = this.freios.summarizeAlert(
            p.agenteId,
            `${p.rotinaId ?? ''}|${p.titulo || p.texto.slice(0, 80)}`,
            t,
          )
          if (n > 0) {
            for (const ev of batch) this.db.discardEvent(ev.id)
            this.db.register({
              workspaceId: p.workspaceId,
              tipo: 'freio.alerta',
              atorTipo: 'system',
              atorId: null,
              resumo: coreTranslator(this.languageOf(agent)).plural('fila.alertaResumo', n, {
                titulo: p.titulo || p.texto.slice(0, 60),
              }),
              dados: { agenteId: p.agenteId, repeticoes: n, eventos: batch.length },
            })
            continue
          }
        }
        if (!this.freios.canStart(p.agenteId, t)) {
          const ofPerson = p.tipo === 'message' || p.tipo === 'continue' || p.tipo === 'redo'
          if (ofPerson) {
            used.add(p.agenteId)
            if (p.conversaId && this.freios.shouldNotifyCeiling(p.agenteId, t)) {
              const m = this.db.createMessage({
                conversaId: p.conversaId,
                threadId: p.threadId,
                autorTipo: 'agent',
                autorId: agent.id,
                texto: coreTranslator(this.timeLanguage(p.pessoaId, agent)).t('fila.teto.aviso'),
                partes: [],
                execucaoId: null,
              })
              this.notify(p.workspaceId, { tipo: 'mensagem', conversaId: p.conversaId, mensagem: m })
            }
            continue
          }
          for (const ev of batch) this.db.discardEvent(ev.id)
          this.db.register({
            workspaceId: p.workspaceId,
            tipo: 'freio.teto',
            atorTipo: 'system',
            atorId: null,
            resumo: coreTranslator(this.languageOf(agent)).t('fila.teto.recusado', { nome: agent.nome }),
            dados: { agenteId: p.agenteId, eventos: batch.length },
          })
          continue
        }
        used.add(p.agenteId)
        const last = batch.at(-1) as InputEventRecord
        const e = this.db.createRun({
          workspaceId: p.workspaceId,
          agenteId: p.agenteId,
          conversaId: p.conversaId,
          threadId: p.threadId,
          tarefaId: p.tarefaId,
          rotinaId: p.rotinaId,
          pessoaId: last.pessoaId,
          pedido: batchRequest(batch),
          titulo: p.titulo || p.texto.slice(0, 80),
          outsideOrigin: p.outsideOrigin,
        })
        this.db.enableEvents(
          batch.map((ev) => ev.id),
          e.id,
        )
        created.push(e)
      }
    })
    for (const e of created) this.notify(e.workspaceId, { tipo: 'execucao', execucao: e })
    return created.length
  }

  protected closeEvents(runId: Id) {
    const e = this.db.getRun(runId)
    if (!e) return
    if (e.estado === 'ready') this.db.closeEvents(e.id, 'done')
    else if (e.estado === 'failed' || e.estado === 'stopped') this.db.closeEvents(e.id, 'failed')
  }

  async idle(limitMs = 5000) {
    const end = now() + limitMs
    while (now() < end) {
      if (
        this.emCurso.size === 0 &&
        this.julgando.size === 0 &&
        !this.db.queueNext() &&
        !this.db.hasPendingEvents()
      )
        return
      await Bun.sleep(10)
    }
    throw new Error('the engine did not become idle in time')
  }

  protected processa() {
    if (this.trava) return
    this.consumeEvents()
    const max = this.o.paralelas ?? 4
    while (this.emCurso.size < max) {
      const running = this.db.getFromQueue(this.workerId, this.leaseMs)
      if (!running) return
      const e = running
      const ctrl = new AbortController()
      this.emCurso.set(e.id, ctrl)
      this.notify(e.workspaceId, { tipo: 'execucao', execucao: running })
      this.delegationMark(running, 'working')
      const start = now()
      this.log.info('run started', runFields(e))
      this.runWithBrake(running, ctrl.signal)
        .catch((error) => this.log.error('run failed', { ...runFields(e), erro: describeError(error) }))
        .finally(() => {
          this.log.info('run finished', {
            ...runFields(e),
            estado: this.db.getRun(e.id)?.estado ?? null,
            ms: now() - start,
          })
          this.emCurso.delete(e.id)
          this.closeEvents(e.id)
          this.processa()
        })
    }
  }

  protected async runWithBrake(e: Run, signal: AbortSignal) {
    const agent = this.db.agent(e.agenteId)
    if (agent?.provedor !== 'ollama') return this.exec(e, signal)
    const max = this.o.paralelasLocais ?? 2
    while (this.locaisRodando >= max) {
      if (signal.aborted) return
      const left = await new Promise<boolean>((ok) => {
        const time = () => {
          signal.removeEventListener('abort', abort)
          ok(false)
        }
        const abort = () => {
          const i = this.esperaLocal.indexOf(time)
          if (i >= 0) this.esperaLocal.splice(i, 1)
          ok(true)
        }
        this.esperaLocal.push(time)
        signal.addEventListener('abort', abort, { once: true })
      })
      if (left) return
    }
    this.locaisRodando++
    try {
      await this.exec(e, signal)
    } finally {
      this.locaisRodando--
      this.esperaLocal.shift()?.()
    }
  }

  skillDraft(runId: Id): RunSkill {
    const e = this.db.getRun(runId)
    if (!e) throw new SkillError('Run not found.')
    const agent = this.db.agent(e.agenteId)
    const ws = agent ? this.db.workspace(agent.workspaceId) : null
    if (!agent || !ws) throw new SkillError('Run not found.')
    const access = {
      ...agent,
      acessos: { ...agent.acessos, management: effectiveAccess(agent, 'management', ws.ajustes.principalId) },
    }
    const kit = [
      ...available(access.acessos).filter((f) => access.maquinaId || !OF_MACHINE.has(f.nome)),
      ...(this.o.apps?.toolsFor(access) ?? []),
    ]
    const approved = new Set(
      this.db
        .runApprovals(e.id)
        .map((a) => (a as { chamadaId?: string }).chamadaId)
        .filter((x): x is string => !!x),
    )
    const language = this.timeLanguage(e.pessoaId, this.db.agent(e.agenteId))
    const find = (name: string) => kit.find((f) => f.nome === englishTool(name))
    return runSkill(e, englishTurns(this.db.history<Turn>(e.id)), find, approved, language)
  }
}

export function batchRequest(batch: InputEventRecord[]) {
  if (batch.length === 1) return (batch[0] as InputEventRecord).texto
  const body = batch.map((ev, i) => `${i + 1}. ${ev.texto}`).join('\n\n')
  return `${batch.length} messages arrived in a row. Answer all of them at once, in a single reply:\n\n${body}`
}
