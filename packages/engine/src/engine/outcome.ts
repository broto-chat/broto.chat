import {
  type Agent,
  type Check,
  canAskAgain,
  describeError,
  equalAlmost,
  type Id,
  inLanguage,
  keyDepth,
  MAX_CHAIN,
  MAX_TASK_ROUNDS,
  type Message,
  OPEN_DELEGATION,
  type Part,
  promisedReturn,
  type Run,
  readCheck,
  type Step,
  type TaskPlanItem,
  textMarked,
  VERIFIER_SYSTEM,
  verifyByRules,
  type Workspace,
} from '@broto/types'
import { coreTranslator } from '../catalogs/core'
import { EVALUATOR_SYSTEM, evaluationRequest, readEvaluation } from '../curation'
import { type Call, englishTurns, type ResponseRecord, type Turn } from '../history'
import { mayTeach, routineLimit } from '../management/check'
import { afterOf, extractiveSummary, FOLD_FROM, SUMMARY_SYSTEM, summaryRequest, WINDOW } from '../memory'
import { actionLines } from '../providers/cliRequest'
import { isStatusWithoutNews, routineAsksForFullStatus } from '../status'
import { actionOf } from '../tools'
import { agentFolder, type Tool } from '../tools/common'
import { ofTask } from '../tools/result'
import { judgeWakeBefore, shouldWake, WAKE_JUDGE_SYSTEM, wakeJudgeRequest } from '../wakeJudge'
import {
  hasSilence,
  now,
  requestText,
  runFields,
  SILENCE,
  summaryOf,
  titleOf,
  withoutSilence,
} from './common'
import { ControlEngine } from './control'
import { wholeReply } from './cutReply'

export abstract class OutcomeEngine extends ControlEngine {
  protected async maybeSummarize(e: Run, agent: Agent) {
    if (!e.conversaId) return
    const key = `${e.conversaId}:${e.threadId ?? ''}`
    if (this.resumindo.has(key)) return
    const previous = this.db.conversationSummary(e.conversaId, e.threadId)
    const lines = afterOf(this.linesOf(e.conversaId, e.threadId), previous)
    if (lines.length < WINDOW + FOLD_FROM) return
    const fold = lines.slice(0, lines.length - WINDOW)
    const lastOne = fold[fold.length - 1]
    if (!lastOne) return
    this.resumindo.add(key)
    try {
      let text = ''
      if (agent.provedor !== 'demo') {
        try {
          const r = await this.provider(agent).responde({
            sistema: SUMMARY_SYSTEM,
            leve: true,
            turnos: [{ papel: 'usuario', texto: summaryRequest(previous?.texto ?? '', fold) }],
            ferramentas: [],
            modelo: agent.modelo,
            esforco: 'low',
            pasta: agentFolder(this.o.dataDir, agent.id),
          })
          this.db.updateRun(e.id, { tokens: r.uso })
          text = wholeReply(r).texto.trim()
        } catch {}
      }
      if (!text) text = extractiveSummary(previous?.texto ?? '', fold)
      this.db.saveConversationSummary(
        e.conversaId,
        e.threadId,
        text.slice(0, 6000),
        { em: lastOne.em, id: lastOne.id },
        (previous?.mensagens ?? 0) + fold.length,
      )
    } finally {
      this.resumindo.delete(key)
    }
  }

  protected async verify(
    agent: Agent,
    ws: Workspace,
    e: Run,
    f: Tool,
    c: Call,
    spend: (usage: ResponseRecord['uso']) => void,
  ) {
    const language = this.timeLanguage(e.pessoaId, agent)
    const detail = `${c.nome} ${summaryOf(c)}`
    const byRules = inLanguage(language, () => verifyByRules(actionOf(f, c.argumentos), detail, e.pedido))
    let v: Check = byRules
    if (byRules.permitir && ws.ajustes.autonomia.verificador === 'modelo') {
      try {
        const r = await this.provider(agent).responde({
          sistema: VERIFIER_SYSTEM,
          leve: true,
          keepModel: true,
          turnos: [
            {
              papel: 'usuario',
              texto: `Person's request:\n${e.pedido.slice(0, 4000)}\n\nAction the agent wants to take:\n${titleOf(f, c.argumentos)}\n${detail.slice(0, 2000)}`,
            },
          ],
          ferramentas: [],
          modelo: agent.modelo,
          esforco: 'low',
          pasta: agentFolder(this.o.dataDir, agent.id),
        })
        spend(r.uso)
        v = readCheck(r.texto)
      } catch (error) {
        this.log.error('step failed', { ...runFields(e, 'verificador'), erro: describeError(error) })
        v = {
          permitir: false,
          motivo: coreTranslator(this.timeLanguage(e.pessoaId, agent)).t('desfecho.conferenciaSemResposta'),
          unanswered: true,
        }
      }
    }
    if (!v.permitir)
      this.db.register({
        workspaceId: ws.id,
        tipo: 'autonomia.barrada',
        atorTipo: 'agent',
        atorId: agent.id,
        resumo: coreTranslator(this.languageOf(agent)).t('desfecho.barrou', {
          acao: titleOf(f, c.argumentos, this.languageOf(agent)),
          motivo: v.motivo,
        }),
        dados: { execucaoId: e.id, ferramenta: c.nome },
      })
    return v
  }

  protected postRequest(e: Run, agent: Agent, approvalId: Id, title: string) {
    if (!e.conversaId) return
    const lastOne = this.db
      .messages(e.conversaId, e.threadId ? { threadId: e.threadId } : { limite: 1 })
      .at(-1)
    const mergeInIt =
      lastOne &&
      lastOne.execucaoId === e.id &&
      lastOne.autorTipo === 'agent' &&
      lastOne.autorId === agent.id &&
      lastOne.partes.length > 0 &&
      lastOne.partes.every((p) => p.tipo === 'approval')
    if (lastOne && mergeInIt) {
      const parts: Part[] = [...lastOne.partes, { tipo: 'approval', aprovacaoId: approvalId }]
      const m = this.db.updateMessage(lastOne.id, {
        texto: requestText(parts.length, title, this.timeLanguage(e.pessoaId, agent)),
        partes: parts,
      })
      if (m) {
        this.notify(e.workspaceId, { tipo: 'mensagem-alterada', conversaId: e.conversaId, mensagem: m })
        return
      }
    }
    this.post(e, agent, requestText(1, title, this.timeLanguage(e.pessoaId, agent)), [
      { tipo: 'approval', aprovacaoId: approvalId },
    ])
  }

  protected post(e: Run, agent: Agent, text: string, parts: Part[]) {
    if (!e.conversaId) return null
    const m = this.db.createMessage({
      conversaId: e.conversaId,
      threadId: e.threadId,
      autorTipo: 'agent',
      autorId: agent.id,
      texto: text,
      partes: parts,
      execucaoId: e.id,
    })
    this.notify(e.workspaceId, { tipo: 'mensagem', conversaId: e.conversaId, mensagem: m })
    return m
  }

  protected withoutPerson(e: Run) {
    if (e.delegacaoId) return false
    const events = this.db.runEvents(e.id)
    if (!events.length) return false
    return !events.some(
      (ev) =>
        (ev.tipo === 'message' &&
          (!ev.chave || ev.chave.startsWith('mensagem:') || ev.chave.startsWith('decisao:'))) ||
        ev.tipo === 'redo',
    )
  }

  protected repeat(e: Run, agent: Agent, text: string) {
    if (!e.conversaId || !text) return false
    const lastOne = this.db
      .messages(e.conversaId, e.threadId ? { threadId: e.threadId } : { limite: 3 })
      .at(-1)
    const repeated =
      !!lastOne &&
      lastOne.autorTipo === 'agent' &&
      lastOne.autorId === agent.id &&
      now() - lastOne.criadoEm < 30 * 60_000 &&
      equalAlmost(lastOne.texto, text, 0.35)
    if (repeated)
      this.db.register({
        workspaceId: e.workspaceId,
        tipo: 'agente.calou',
        atorTipo: 'agent',
        atorId: agent.id,
        resumo: coreTranslator(this.languageOf(agent)).t('desfecho.calouRepetir', { nome: agent.nome }),
        dados: { execucaoId: e.id, conversaId: e.conversaId },
      })
    return repeated
  }

  protected newStatus(e: Run, agent: Agent, text: string) {
    if (!e.conversaId || !isStatusWithoutNews(text)) return false
    const previous = this.db
      .messages(e.conversaId, e.threadId ? { threadId: e.threadId } : { limite: 30 })
      .filter((m) => m.autorTipo === 'agent' && m.autorId === agent.id && now() - m.criadoEm < 3 * 3_600_000)
      .at(-1)
    const repeated = Boolean(previous && isStatusWithoutNews(previous.texto))
    if (repeated)
      this.db.register({
        workspaceId: e.workspaceId,
        tipo: 'agente.calou',
        atorTipo: 'agent',
        atorId: agent.id,
        resumo: coreTranslator(this.languageOf(agent)).t('desfecho.calouStatus', { nome: agent.nome }),
        dados: { execucaoId: e.id, conversaId: e.conversaId },
      })
    return repeated
  }

  protected wakeMarked(e: Run, agent: Agent, m: Message) {
    const conversation = e.conversaId ? this.db.conversation(e.conversaId) : null
    if (conversation?.tipo !== 'channel' || !m.texto) return
    const modes = conversation.respostas ?? {}
    const whoRequested = e.delegacaoId ? this.db.delegation(e.delegacaoId)?.deAgenteId : null
    const team = this.db.agents(e.workspaceId).filter((a) => !a.arquivado)
    const candidates = team.filter(
      (a) => a.id !== agent.id && a.id !== whoRequested && modes[a.id] !== 'nunca',
    )
    const ids = textMarked(m.texto, candidates, team)
    if (!ids.length) return
    const events = this.db.runEvents(e.id)
    const ofPerson = events.some(
      (ev) =>
        ev.tipo === 'message' && (ev.chave?.startsWith('mensagem:') || ev.chave?.startsWith('decisao:')),
    )
    const step = (ofPerson ? 0 : Math.max(0, ...events.map((ev) => keyDepth(ev.chave)))) + 1
    if (step > MAX_CHAIN) {
      this.db.register({
        workspaceId: e.workspaceId,
        tipo: 'agente.cadeia_longa',
        atorTipo: 'agent',
        atorId: agent.id,
        resumo: coreTranslator(this.languageOf(agent)).t('desfecho.cadeiaLonga', {
          nome: agent.nome,
          max: MAX_CHAIN,
        }),
        dados: { execucaoId: e.id, conversaId: conversation.id },
      })
      return
    }
    const t = now()
    for (const id of ids) {
      const pair = [agent.id, id].sort().join('|')
      const times = (this.pares.get(pair) ?? []).filter((x) => t - x < 30 * 60_000)
      if (times.length >= 8) continue
      this.pares.set(pair, [...times, t])
      const wake = () => {
        if (this.db.addParticipant(conversation.id, { tipo: 'agent', id }))
          this.notify(e.workspaceId, { tipo: 'conversa', conversa: conversation })
        this.receive({
          workspaceId: e.workspaceId,
          agenteId: id,
          tipo: 'message',
          chave: `marca:${m.id}:${id}:${step}`,
          conversaId: conversation.id,
          threadId: e.threadId,
          pessoaId: e.pessoaId,
          texto: `${agent.nome} wrote in #${conversation.nome}: ${m.texto}`,
          titulo: m.texto.slice(0, 80),
          outsideOrigin: e.outsideOrigin,
        })
      }
      const target = candidates.find((a) => a.id === id)
      if (!target || !judgeWakeBefore(target)) {
        wake()
        continue
      }
      const judgment = this.needsWake(e, target, agent, m.texto).then(
        (yes) => {
          if (yes) wake()
          else
            this.db.register({
              workspaceId: e.workspaceId,
              tipo: 'agente.nao_acordou',
              atorTipo: 'agent',
              atorId: agent.id,
              resumo: coreTranslator(this.languageOf(agent)).t('desfecho.naoAcordou', {
                alvo: target.nome,
                nome: agent.nome,
              }),
              dados: { execucaoId: e.id, conversaId: conversation.id, mensagemId: m.id, agenteId: target.id },
            })
        },
        (error) => {
          this.log.error('step failed', { ...runFields(e, 'juiz de acordar'), erro: describeError(error) })
          wake()
        },
      )
      this.julgando.add(judgment)
      judgment.finally(() => this.julgando.delete(judgment)).catch(() => {})
    }
  }

  protected async needsWake(e: Run, target: Agent, author: Agent, text: string) {
    const r = await this.provider(target).responde({
      sistema: WAKE_JUDGE_SYSTEM,
      leve: true,
      turnos: [{ papel: 'usuario', texto: wakeJudgeRequest(target, author, text) }],
      ferramentas: [],
      modelo: target.modelo,
      esforco: 'low',
      pasta: agentFolder(this.o.dataDir, target.id),
    })
    this.db.updateRun(e.id, { tokens: r.uso })
    return shouldWake(r.texto)
  }

  protected fulfillPromise(e: Run, agent: Agent, text: string) {
    const minutes = promisedReturn(text)
    if (minutes === null || this.comVolta.has(e.id) || !e.conversaId || e.outsideOrigin) return
    if (this.db.originDelegations(e.id).some((d) => OPEN_DELEGATION.includes(d.estado))) return
    const ws = this.db.workspace(e.workspaceId)
    if (!ws || !mayTeach(this.db, ws, agent.id, e.pessoaId ?? agent.responsavelId)) return
    const snippet = text.replace(/\s+/g, ' ').slice(0, 300)
    const r = this.db.createRoutine({
      workspaceId: e.workspaceId,
      agenteId: agent.id,
      nome: coreTranslator(this.languageOf(agent)).t('desfecho.retornoNome', {
        trecho: snippet.slice(0, 60),
      }),
      quando: 'once',
      instrucao: `You had said: "${snippet}". Check how it is now and report what changed. If nothing has changed since your last message, answer only ${SILENCE}: a repeated status helps nobody.${ofTask(this.db, e.tarefaId)}`,
      conversaId: e.conversaId,
      limitedTo: routineLimit(this.db, ws, e.pessoaId ?? agent.responsavelId, agent.id),
      proximaEm: now() + minutes * 60_000,
    })
    this.comVolta.add(e.id)
    this.notify(e.workspaceId, { tipo: 'rotina', rotina: r })
    this.db.register({
      workspaceId: e.workspaceId,
      tipo: 'agente.retorno_marcado',
      atorTipo: 'system',
      atorId: null,
      resumo: coreTranslator(this.languageOf(agent)).t('desfecho.retornoMarcado', {
        nome: agent.nome,
        minutos: minutes,
      }),
      dados: { execucaoId: e.id, rotinaId: r.id },
    })
  }

  protected fullStatusRun(e: Run) {
    return Boolean(e.rotinaId) && routineAsksForFullStatus(this.db.routine(e.rotinaId as Id))
  }

  protected conclude(e: Run, agent: Agent, text: string, steps: Step[], parts: Part[]) {
    const withSteps: Part[] = steps.length ? [{ tipo: 'steps', itens: steps }, ...parts] : parts
    const withoutPerson = this.withoutPerson(e)
    const clean = withoutSilence(text).trim()
    const empty = !clean && !parts.length
    const reacted =
      e.conversaId && empty ? this.db.agentReactedSince(agent.id, e.conversaId as Id, e.criadoEm) : false
    const fullStatus = Boolean(clean) && this.fullStatusRun(e)
    const mayStayQuiet = (Boolean(e.rotinaId) || withoutPerson) && !fullStatus
    const quiet =
      reacted ||
      (mayStayQuiet && hasSilence(text) && !parts.length) ||
      (withoutPerson && !fullStatus && !parts.length && this.repeat(e, agent, clean)) ||
      (mayStayQuiet && !parts.length && this.newStatus(e, agent, clean))
    if (empty && !quiet && this.awaitsReply(e)) {
      const notice = coreTranslator(this.timeLanguage(e.pessoaId, agent)).t('desfecho.semResposta', {
        nome: agent.nome,
      })
      this.post(e, agent, notice, [...withSteps, this.unansweredPart(e, agent)])
    } else if (!quiet && !empty) {
      const m = this.post(e, agent, clean, withSteps)
      if (m) this.wakeMarked(e, agent, m)
    }
    if (!quiet) this.fulfillPromise(e, agent, clean)
    this.state(e.workspaceId, agent.id, 'replied')
    if (empty && !reacted) this.closeDelegation(e, 'failed', 'finished without replying')
    else this.closeDelegation(e, 'completed', text)
    this.maybeSummarize(e, agent).catch((error) =>
      this.log.error('step failed', { ...runFields(e, 'resumo'), erro: describeError(error) }),
    )
    if (e.tarefaId) this.followTask(e, agent, text)
    if (e.rotinaId) {
      const r = this.db.updateRoutine(e.rotinaId, { ultimoEstado: 'ready' })
      if (r) this.notify(e.workspaceId, { tipo: 'rotina', rotina: r })
    }
  }

  carryOver(from: Run, to: Run, delivered: string | null) {
    const history = englishTurns(this.db.history<Turn>(from.id))
    const head = history[0]
    let carried = head?.papel === 'usuario' ? (head.carried ?? '') : ''
    if (delivered !== null) {
      const done = actionLines(history)
      const actions = done ? `\n\nThese actions were already taken. Do not repeat them.\n\n${done}` : ''
      const sent = delivered
        ? `\n\nThe person already received the text below. Continue from where it stops, without repeating it.\n\n${delivered.slice(-4000)}`
        : ''
      if (actions || sent)
        carried += `\n\n(Your previous reply to this request was not finished. Continue it.)${actions}${sent}`
    }
    if (carried) this.db.updateRun(to.id, { historico: [{ papel: 'usuario', texto: '', carried }] })
  }

  protected awaitsReply(e: Run) {
    return (
      Boolean(e.conversaId && e.pessoaId) &&
      !e.rotinaId &&
      !e.tarefaId &&
      !e.delegacaoId &&
      !this.withoutPerson(e)
    )
  }

  protected unansweredPart(e: Run, agent: Agent, cut = false): Part {
    return {
      tipo: 'unanswered',
      runId: e.id,
      agentId: agent.id,
      askerId: canAskAgain(e) ? e.pessoaId : null,
      ...(cut ? { cut } : {}),
    }
  }

  protected cutParts(e: Run, agent: Agent, steps: Step[]): [before: Part[], after: Part[]] {
    if (!this.awaitsReply(e)) return [[], []]
    const done: Part[] = steps.length ? [{ tipo: 'steps', itens: steps }] : []
    return [done, [this.unansweredPart(e, agent, true)]]
  }

  protected waitSomeone(e: Run) {
    if (this.comVolta.has(e.id)) return true
    if (this.db.runApprovals(e.id).some((a) => a.estado === 'pending')) return true
    return this.db.originDelegations(e.id).some((d) => OPEN_DELEGATION.includes(d.estado))
  }

  protected followTask(e: Run, agent: Agent, response = '') {
    const t = this.db.task(e.tarefaId as Id)
    if (!t) return
    const open = t.plano.filter((i) => !i.feito)
    if (!open.length && t.plano.length >= 2) {
      this.evaluateTask(e, agent, response).catch((error) => {
        this.log.error('step failed', { ...runFields(e, 'evaluation'), erro: describeError(error) })
        this.toReview(e.workspaceId, t.id)
      })
      return
    }
    const inPlanSecond = this.db
      .agentJobs(agent.id, 20)
      .some(
        (x) => x.id !== e.id && x.tarefaId === t.id && ['queued', 'running', 'waiting'].includes(x.estado),
      )
    if (inPlanSecond && open.length) {
      if (t.estado !== 'doing') {
        const x = this.db.updateTask(t.id, { estado: 'doing' })
        if (x) this.notify(e.workspaceId, { tipo: 'tarefa', tarefa: x })
      }
      return
    }
    const wait = this.waitSomeone(e)
    const mark = `${t.plano.filter((i) => i.feito).length}|${t.progresso.length}|${t.provas.length}`
    const stopped = this.marcaDaVolta.get(t.id) === mark
    if ((open.length || !t.plano.length) && (wait || (stopped && open.length))) {
      this.marcaDaVolta.delete(t.id)
      const x = this.db.updateTask(t.id, { estado: 'doing' })
      if (x) this.notify(e.workspaceId, { tipo: 'tarefa', tarefa: x })
      if (stopped && !wait) {
        const c = this.db.commentTask(t.id, {
          autorTipo: 'agent',
          autorId: agent.id,
          texto: coreTranslator(this.languageOf(agent)).t('desfecho.voltouSemAvancar', {
            resposta:
              response.replace(/\s+/g, ' ').slice(0, 400) ||
              coreTranslator(this.languageOf(agent)).t('desfecho.vazia'),
          }),
        })
        if (c) this.notify(e.workspaceId, { tipo: 'tarefa', tarefa: c })
      }
      return
    }
    if (t.continuar && open.length && t.voltas < MAX_TASK_ROUNDS && !agent.pausado) {
      this.marcaDaVolta.set(t.id, mark)
      const x = this.db.updateTask(t.id, { voltas: t.voltas + 1, estado: 'doing' })
      if (x) this.notify(e.workspaceId, { tipo: 'tarefa', tarefa: x })
      const next = open[0] as TaskPlanItem
      this.receive({
        workspaceId: e.workspaceId,
        agenteId: agent.id,
        tipo: 'continue',
        chave: `continuar:${t.id}:${t.voltas + 1}`,
        conversaId: e.conversaId,
        tarefaId: t.id,
        pessoaId: e.pessoaId,
        texto: `Task #${t.numero}: ${t.titulo}\n\nContinue from where you stopped. Next item: ${next.id}. ${next.texto}`,
        titulo: t.titulo,
        outsideOrigin: e.outsideOrigin,
      })
      return
    }
    this.toReview(e.workspaceId, t.id)
  }

  protected toReview(ws: Id, taskId: Id) {
    const x = this.db.updateTask(taskId, { estado: 'review' })
    if (x) this.notify(ws, { tipo: 'tarefa', tarefa: x })
  }

  protected continueTask(e: Run, agent: Agent, taskId: Id, extra = '') {
    const t = this.db.task(taskId)
    const next = t?.plano.find((i) => !i.feito)
    if (!t || !next) return
    const x = this.db.updateTask(t.id, { voltas: t.voltas + 1, estado: 'doing' })
    if (x) this.notify(e.workspaceId, { tipo: 'tarefa', tarefa: x })
    this.receive({
      workspaceId: e.workspaceId,
      agenteId: agent.id,
      tipo: 'continue',
      chave: `continuar:${t.id}:${t.voltas + 1}`,
      conversaId: e.conversaId,
      tarefaId: t.id,
      pessoaId: e.pessoaId,
      texto: `Task #${t.numero}: ${t.titulo}\n\n${extra}Continue from where you stopped. Next item: ${next.id}. ${next.texto}`,
      titulo: t.titulo,
      outsideOrigin: e.outsideOrigin,
    })
  }

  protected async evaluateTask(e: Run, agent: Agent, response: string) {
    const t = this.db.task(e.tarefaId as Id)
    if (!t) return
    let text = 'APPROVED: no model to evaluate'
    if (agent.provedor !== 'demo') {
      const r = await this.provider(agent).responde({
        sistema: EVALUATOR_SYSTEM,
        leve: true,
        keepModel: true,
        turnos: [{ papel: 'usuario', texto: evaluationRequest({ ...t, resposta: response }) }],
        ferramentas: [],
        modelo: agent.modelo,
        esforco: 'medium',
        pasta: agentFolder(this.o.dataDir, agent.id),
      })
      this.db.updateRun(e.id, { tokens: r.uso })
      text = wholeReply(r).texto
    }
    const a = readEvaluation(
      text,
      t.plano.map((i) => i.id),
    )
    const tr = coreTranslator(this.languageOf(agent))
    const comment = (msg: string) => {
      const x = this.db.commentTask(t.id, { autorTipo: 'agent', autorId: agent.id, texto: msg })
      if (x) this.notify(e.workspaceId, { tipo: 'tarefa', tarefa: x })
    }
    if (!a.aprovado && t.continuar && t.voltas < MAX_TASK_ROUNDS && !agent.pausado) {
      const plan = t.plano.map((i) =>
        a.refazer.includes(i.id) ? { ...i, feito: false, verificacao: '' } : i,
      )
      this.db.updateTask(t.id, { plano: plan })
      comment(tr.t('desfecho.avaliacaoRefazer', { itens: a.refazer.join(', '), motivo: a.motivo }))
      this.continueTask(e, agent, t.id, `The evaluation asked to redo: ${a.motivo}\n\n`)
      return
    }
    comment(
      a.aprovado
        ? tr.t('desfecho.avaliacaoAprovado', {
            motivo: a.motivo || tr.t('desfecho.avaliacaoTudoConferido'),
          })
        : tr.t('desfecho.avaliacaoMotivo', { motivo: a.motivo }),
    )
    this.toReview(e.workspaceId, t.id)
  }
}
