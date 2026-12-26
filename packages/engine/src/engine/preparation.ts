import { copyFile, mkdir, readFile, stat } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import {
  type Agent,
  dateTimeInTimezone,
  type Id,
  nowByLong,
  type Part,
  type Run,
  receivedDeliveryPath,
  receivedPath,
  type Workspace,
} from '@broto/types'
import { coreTranslator } from '../catalogs/core'
import { englishTurns, type Turn } from '../history'
import { afterOf, format, window } from '../memory'
import { agentFolder, attachmentPath } from '../tools/common'
import { languageWhen, now, SILENCE } from './common'
import { OutcomeEngine } from './outcome'

export abstract class PreparationEngine extends OutcomeEngine {
  protected async bringAttachments(e: Run, folder: string, machineId: Id | null) {
    if (!e.conversaId) return
    const msgs = this.db.messages(e.conversaId, e.threadId ? { threadId: e.threadId } : { limite: 300 })
    const ws = this.db.conversation(e.conversaId)?.workspaceId
    if (!ws) return
    for (const m of msgs)
      for (const p of m.partes) {
        if (p.tipo === 'delivery') {
          await this.bringDelivery(p, folder, machineId, e.agenteId)
          continue
        }
        if (p.tipo !== 'attachment') continue
        const relative = receivedPath(p)
        const destination = join(folder, relative)
        const already = await stat(destination).then(
          () => true,
          () => false,
        )
        if (!already)
          try {
            await mkdir(dirname(destination), { recursive: true })
            await copyFile(attachmentPath(this.o.dataDir, ws, p.id), destination)
          } catch {
            continue
          }
        if (machineId) await this.takesForAMachine(machineId, e.agenteId, relative, destination)
      }
  }

  protected async bringDelivery(
    p: Extract<Part, { tipo: 'delivery' }>,
    folder: string,
    machineId: Id | null,
    agentId: Id,
  ) {
    const entry = this.db.delivery(p.entregaId)
    if (!entry) return
    const root = resolve(agentFolder(this.o.dataDir, entry.agenteId))
    const origin = resolve(root, entry.caminho)
    if (origin !== root && !origin.startsWith(`${root}${sep}`)) return
    const relative = receivedDeliveryPath(p)
    const destination = join(folder, relative)
    const already = await stat(destination).then(
      () => true,
      () => false,
    )
    if (!already)
      try {
        const info = await stat(origin)
        if (!info.isFile() || info.size > 100 * 1024 * 1024) return
        await mkdir(dirname(destination), { recursive: true })
        await copyFile(origin, destination)
      } catch {
        return
      }
    if (machineId) await this.takesForAMachine(machineId, agentId, relative, destination)
  }

  protected async takesForAMachine(machineId: Id, agentId: Id, path: string, origin: string) {
    const central = this.o.maquinas
    if (!central?.enabled(machineId)) return
    try {
      const info = await stat(origin)
      if (info.size > 10 * 1024 * 1024) return
      const { existe } = await central.request<{ existe: boolean }>(machineId, {
        tipo: 'arquivo',
        agente: agentId,
        acao: 'existe',
        caminho: path,
      })
      if (existe) return
      const base64 = (await readFile(origin)).toString('base64')
      await central.request(
        machineId,
        { tipo: 'arquivo', agente: agentId, acao: 'escrever', caminho: path, base64 },
        60_000,
      )
    } catch {}
  }

  protected async openHistory(e: Run, agent: Agent, ws: Workspace): Promise<Turn[]> {
    const history = englishTurns(this.db.history<Turn>(e.id))
    const head = history[0]
    if (head && !(head.papel === 'usuario' && !head.texto)) return history
    const carried = head?.papel === 'usuario' ? head.carried : undefined
    history[0] = this.firstTurn(e, agent, ws, await this.localBudget(agent, ws), carried)
    return history
  }

  protected firstTurn(e: Run, agent: Agent, ws: Workspace, budget?: number, carried?: string): Turn {
    const textNow = `Now: ${nowByLong(Date.now(), ws.ajustes.fuso)}, in the timezone ${ws.ajustes.fuso}. Always state times in this timezone.`
    let context =
      ws.ajustes.principalId === agent.id ? `${textNow}\n${this.news(ws, agent)}\n\n` : `${textNow}\n\n`
    if (e.conversaId) {
      const summary = this.db.conversationSummary(e.conversaId, e.threadId)
      const lines = afterOf(this.linesOf(e.conversaId, e.threadId), summary)
      const { recentes, deFora } = window(lines, budget)
      const parts = [
        summary ? `Summary of what came before in this conversation:\n${summary.texto}` : '',
        recentes.length ? `Recent conversation:\n${recentes.map(format).join('\n')}` : '',
        summary || deFora > 0
          ? '(There are older messages. To find something specific that was said, use search_conversation.)'
          : '',
      ].filter(Boolean)
      if (parts.length) context += `${parts.join('\n\n')}\n\n`
    }
    const origin = e.rotinaId ? 'Scheduled routine' : e.tarefaId ? 'Task' : 'Request'
    const silence = this.fullStatusRun(e)
      ? '\n\n(This routine asks for the current picture: send it in full every time, including what has not changed and what is still broken. Do not stay silent because it looks like the last one.)'
      : e.rotinaId
        ? `\n\n(If there is nothing new or useful to report, answer only ${SILENCE} and nothing will be posted.)`
        : this.withoutPerson(e)
          ? `\n\n(Whoever woke you was a colleague or the system, not a person. If nothing has changed since your last message, answer only ${SILENCE}: repeating the same status helps nobody.)`
          : ''
    return {
      papel: 'usuario',
      texto: `${context}${origin}: ${e.pedido}${this.timeMemory(agent, e.pedido)}${silence}${this.taskRoutine(e)}${carried ?? ''}`,
      ...(carried ? { carried } : {}),
    }
  }

  protected taskRoutine(e: Run) {
    const t = e.tarefaId ? this.db.task(e.tarefaId) : null
    if (!t) return ''
    const plan = t.plano.length
      ? `Plan (${t.plano.filter((i) => i.feito).length}/${t.plano.length} done):\n${t.plano
          .map((i) => `${i.feito ? '[x]' : '[ ]'} ${i.id}. ${i.texto}`)
          .join('\n')}`
      : 'No plan yet.'
    const daily = t.progresso.length
      ? `Journal (most recent last):\n${t.progresso
          .slice(-5)
          .map(
            (r) =>
              `- ${dateTimeInTimezone(r.em, this.db.workspace(t.workspaceId)?.ajustes.fuso ?? '')}: ${r.texto}`,
          )
          .join('\n')}`
      : ''
    return [
      '',
      '',
      plan,
      daily,
      'How to work on this task: if it has more than one step and no plan, create one with plan. Take one open item at a time; ' +
        'when done, check that it works and use check_item saying how you checked. Before ending, record with log_progress ' +
        'what is done and what comes next. Leave everything in a clean state that another session can continue.',
    ]
      .filter((x, i) => i < 2 || x)
      .join('\n')
  }

  protected async teamMachine(ws: Workspace): Promise<Id | null> {
    if (!this.o.maquinaPadrao) return null
    try {
      const id = await this.o.maquinaPadrao(ws)
      return id && this.db.machine(id)?.workspaceId === ws.id ? id : null
    } catch {
      return null
    }
  }

  protected postponePreciseIf(e: Run, agent: Agent, ws: Workspace) {
    const t = now()
    const language = this.timeLanguage(e.pessoaId, agent)
    const { t: tr } = coreTranslator(language)
    const postpone = (until: number, because: string) => {
      const x = this.db.updateRun(e.id, { estado: 'queued', tentarEm: until, erro: because })
      if (x) this.notify(ws.id, { tipo: 'execucao', execucao: x })
      this.state(ws.id, agent.id, 'waiting', because)
      return true
    }
    const account = this.o.contas?.contaPara(agent, new Set())
    if (
      account &&
      (account.tipo === 'esgotadas' || account.tipo === 'fixa') &&
      account.voltaEm &&
      account.voltaEm > t
    ) {
      const when = languageWhen(account.voltaEm + 60_000, ws.ajustes.fuso, language)
      const notice = tr('adia.limiteConta', { quando: when })
      const starts = (['en', 'pt-BR'] as const).map((i) => coreTranslator(i).t('adia.limiteConta.inicio'))
      if (e.conversaId && !this.withoutPerson(e)) {
        const lastOne = this.db
          .messages(e.conversaId, e.threadId ? { threadId: e.threadId } : { limite: 1 })
          .at(-1)
        if (!starts.some((p) => lastOne?.texto.startsWith(p))) this.post(e, agent, notice, [])
      }
      return postpone(account.voltaEm + 60_000, tr('adia.esperaConta', { quando: when }))
    }
    const automatic = this.automatic(e)
    if (automatic && agent.maquinaId && this.o.maquinas && !this.o.maquinas.enabled(agent.maquinaId))
      return postpone(t + 2 * 60_000, tr('adia.esperaMaquina'))
    if (automatic) {
      let background = 0
      let automaticItems = 0
      for (const id of this.emCurso.keys()) {
        if (id === e.id) break
        const x = this.db.getRun(id)
        if (!x || x.workspaceId !== ws.id) continue
        if (x.segundoPlano) background++
        if (this.automatic(x)) automaticItems++
      }
      if (e.segundoPlano && background >= (this.o.segundoPlanoPorWorkspace ?? 2))
        return postpone(t + 30_000, tr('adia.vezSegundoPlano'))
      if (automaticItems >= (this.o.automaticasPorWorkspace ?? 4))
        return postpone(t + 30_000, tr('adia.vezAutomaticos'))
    }
    if (e.erro) {
      const x = this.db.updateRun(e.id, { erro: null })
      if (x) this.notify(ws.id, { tipo: 'execucao', execucao: x })
    }
    return false
  }

  protected automatic(e: Run) {
    return Boolean(e.rotinaId) || e.segundoPlano || (Boolean(e.tarefaId) && this.withoutPerson(e))
  }
}
