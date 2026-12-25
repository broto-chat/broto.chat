import type { Db } from '@broto/db'
import { HousekeepingTable } from '@broto/db/housekeeping'
import {
  type Agent,
  DEFAULT_HOUSEKEEPING,
  type FolderMeasurement,
  HOUSEKEEPING_GROUP,
  type HousekeepingDecision,
  type HousekeepingFinding,
  healthOf,
  housekeepingOptions,
  type Id,
  lowDisk,
  readableSpace,
  screenLanguage,
  suggestNames,
  type Task,
  type Workspace,
} from '@broto/types'
import { coreTranslator } from './catalogs/core'
import {
  AGENT_DEADLINE_MS,
  ARCHIVED_AGO_MS,
  BRAIN_NOTICE_MS,
  COMMAND_DELETE_FOLDER,
  COPY_SCRIPT,
  commandRemove,
  commandSaveAndRemove,
  copyDestination,
  copyNote,
  copyPrefix,
  DISK_NOTICE_MS,
  type FolderCopy,
  HOUSEKEEP_EVERY_MS,
  KEEP_FOLDER_MS,
  MEASURE_EVERY_MS,
  NUDGES_PER_ROUND,
  POSTPONEMENT_MS,
  RESOLVED_FORGET_MS,
  readCopies,
  readSpace,
  readTidying,
  requestOnHousekeeper,
  SCRIPT_TIDY,
  SLACK_CONTINUE_MS,
  SPACE_SCRIPT,
  TIDY_EVERY_MS,
  taskNote,
  taskProblem,
} from './housekeeping'
import {
  candidatesForReplacement,
  judgmentRequest,
  REPLACED_SYSTEM,
  readJudgment,
  SUMMARY_EVERY_MS,
  weekSummary,
} from './weekHousekeeping'

type NewEvent = Parameters<Db['createEvent']>[0]

export interface DepsHousekeeping {
  db: Db
  recebe: (d: NewEvent) => unknown
  direta: (workspaceId: Id, personId: Id, agent: Agent) => { id: Id }
  roda: (agent: Agent, command: string) => Promise<{ codigo: number; saida: string } | null>
  posta: (conversationId: Id, agent: Agent, text: string) => void
  julga?: (agent: Agent, system: string, text: string) => Promise<string>
  agora?: () => number
}

export interface HousekeepingSummary {
  removidas: string[]
  guardadas: string[]
  cutucados: number
  perguntados: number
  resolvidos: number
  medidas: number
  avisos: number
  apagadas: string[]
  ramos: string[]
  clones: { pasta: string; kb: number }[]
}

type Question = string | (() => Promise<string>)

const HOUSEKEEPER_NAME = 'Zeca'

export class Housekeeping {
  private ultima = new Map<Id, number>()
  private arrumado = new Map<string, number>()
  private rodando = false
  private readonly achados: HousekeepingTable

  constructor(private d: DepsHousekeeping) {
    this.achados = new HousekeepingTable(d.db)
  }

  private get agora() {
    return (this.d.agora ?? Date.now)()
  }

  async rollback() {
    if (this.rodando) return
    this.rodando = true
    try {
      for (const ws of this.d.db.allWorkspaces()) {
        const t = this.agora
        if (t - (this.ultima.get(ws.id) ?? 0) < HOUSEKEEP_EVERY_MS) continue
        this.ultima.set(ws.id, t)
        await this.housekeep(ws.id)
      }
    } finally {
      this.rodando = false
    }
  }

  async housekeep(workspaceId: Id): Promise<HousekeepingSummary | null> {
    const ws = this.d.db.workspace(workspaceId)
    if (!ws) return null
    const settings = ws.ajustes.zeladoria ?? DEFAULT_HOUSEKEEPING
    if (!settings.ligada) return null
    const housekeeper = this.ensureHousekeeper(ws)
    if (housekeeper === 'desligada') return null
    const r: HousekeepingSummary = {
      removidas: [],
      guardadas: [],
      cutucados: 0,
      perguntados: 0,
      resolvidos: 0,
      medidas: 0,
      avisos: 0,
      apagadas: [],
      ramos: [],
      clones: [],
    }
    await this.housekeepTasks(ws, housekeeper, r)
    for (const agent of this.d.db.agents(ws.id)) {
      if ((agent.acessos.comandos ?? 'nenhum') === 'nenhum') continue
      await this.housekeepCopies(ws, agent, housekeeper, r)
    }
    await this.tidy(ws, r)
    for (const agent of this.d.db.agents(ws.id, true)) await this.measure(ws, agent, r)
    this.housekeepDisk(ws, housekeeper, r)
    this.housekeepBrain(ws, housekeeper, r)
    await this.housekeepArchived(ws, housekeeper, r)
    this.summarizeWeek(ws, housekeeper)
    this.achados.forgetResolved(ws.id, this.agora - RESOLVED_FORGET_MS)
    this.achados.forgetMeasurementsWithoutAgent(ws.id)
    if (r.apagadas.length)
      this.d.db.register({
        workspaceId: ws.id,
        tipo: 'zeladoria.pasta_apagada',
        atorTipo: 'system',
        atorId: null,
        resumo: `The housekeeping deleted the folder of ${r.apagadas.join(', ')}, as decided`,
        dados: { agentes: r.apagadas },
      })
    const cleared = [
      r.removidas.length + r.guardadas.length
        ? `${r.removidas.length + r.guardadas.length} work copy(ies)`
        : '',
      r.ramos.length ? `${r.ramos.length} branch(es) already on the remote` : '',
      r.clones.length
        ? `${r.clones.length} unused clone(s) (${readableSpace(r.clones.reduce((t, c) => t + c.kb, 0))})`
        : '',
    ].filter(Boolean)
    if (cleared.length)
      this.d.db.register({
        workspaceId: ws.id,
        tipo: 'zeladoria.limpeza',
        atorTipo: 'system',
        atorId: null,
        resumo: `The housekeeping cleaned ${cleared.join(', ')}`,
        dados: { removidas: r.removidas, guardadas: r.guardadas, ramos: r.ramos, clones: r.clones },
      })
    return r
  }

  private ensureHousekeeper(ws: Workspace): Agent | null | 'desligada' {
    const settings = ws.ajustes.zeladoria ?? DEFAULT_HOUSEKEEPING
    if (settings.agenteId) {
      const a = this.d.db.agent(settings.agenteId)
      if (a && !a.arquivado) return a
      if (a?.arquivado) {
        this.d.db.updateWorkspace(ws.id, { ajustes: { zeladoria: { ligada: false, agenteId: null } } })
        return 'desligada'
      }
    }
    const main = ws.ajustes.principalId ? this.d.db.agent(ws.ajustes.principalId) : null
    const responsible = main?.responsavelId ?? this.d.db.members(ws.id).find((m) => m.cargo === 'owner')?.id
    if (!main || !responsible) return null
    const used = this.d.db.agents(ws.id, true).map((a) => a.nome)
    const name = used.some((u) => u.toLowerCase() === HOUSEKEEPER_NAME.toLowerCase())
      ? (suggestNames(used, 1)[0] ?? null)
      : HOUSEKEEPER_NAME
    if (!name) return null
    const { t } = this.textsFor(responsible)
    const housekeeper = this.d.db.createAgent(ws.id, {
      nome: name,
      funcao: t('housekeeping.role'),
      cor: 'turquoise',
      instrucoes: t('housekeeping.instructions'),
      provedor: main.provedor,
      modelo: main.modelo,
      esforco: 'low',
      responsavelId: responsible,
      acessos: {
        conversas: 'escrever',
        tarefas: 'escrever',
        arquivos: 'nenhum',
        web: 'nenhum',
        computador: 'nenhum',
        memoria: 'nenhum',
        cofre: 'nenhum',
        wiki: 'nenhum',
        [HOUSEKEEPING_GROUP]: 'escrever',
      },
    })
    this.d.db.updateWorkspace(ws.id, { ajustes: { zeladoria: { ligada: true, agenteId: housekeeper.id } } })
    this.d.db.register({
      workspaceId: ws.id,
      tipo: 'zeladoria.zelador',
      atorTipo: 'system',
      atorId: null,
      resumo: t('housekeeping.joined', { nome: name }),
      dados: { agenteId: housekeeper.id, em: this.agora },
    })
    return housekeeper
  }

  private async housekeepTasks(ws: Workspace, housekeeper: Agent | null, r: HousekeepingSummary) {
    const t0 = this.agora
    const tasks = this.d.db.tasks(ws.id)
    const exist = new Set(tasks.map((t) => t.id))
    for (const a of this.achados.open(ws.id))
      if (a.tarefaId && a.tipo !== 'pending_copy' && !exist.has(a.tarefaId)) {
        this.achados.change(a.id, { estado: 'resolved' })
        r.resolvidos++
      }
    const nudged = new Set<Id>()
    for (const t of tasks) {
      const key = `tarefa:${t.id}`
      const language = this.languageFor(this.recipient(ws, housekeeper))
      const problem = taskProblem(t, this.achados.taskRuns(t.id), t0, language)
      const before = this.achados.byKey(ws.id, key)
      if (!problem) {
        if (before && before.estado !== 'resolved' && !this.followWaiting(before, t)) {
          this.achados.change(before.id, { estado: 'resolved' })
          r.resolvidos++
        }
        continue
      }
      const finding =
        before && before.estado !== 'resolved'
          ? before
          : this.achados.doOpen({
              workspaceId: ws.id,
              tipo: problem.tipo,
              chave: key,
              tarefaId: t.id,
              agenteId: t.agenteId,
              pasta: null,
              motivo: problem.motivo,
            })
      const agent = t.agenteId ? this.d.db.agent(t.agenteId) : null
      const canNudge =
        problem.tipo === 'stalled_task' && agent && !agent.pausado && !agent.arquivado ? agent : null
      if (
        canNudge &&
        this.goesNudge(finding, t0) &&
        (nudged.size >= NUDGES_PER_ROUND || nudged.has(canNudge.id))
      )
        continue
      await this.advance(finding, problem.motivo, housekeeper, r, {
        cutuca: canNudge
          ? () => {
              nudged.add(canNudge.id)
              this.d.recebe({
                workspaceId: ws.id,
                agenteId: canNudge.id,
                tipo: 'task',
                chave: `zeladoria:${finding.id}:${t0}`,
                tarefaId: t.id,
                conversaId: t.conversaId,
                pessoaId: t.criadaPor,
                texto: taskNote(t, problem.motivo),
                titulo: t.titulo.slice(0, 80),
              })
            }
          : null,
        pessoa: () => t.criadaPor ?? agent?.responsavelId ?? housekeeper?.responsavelId ?? null,
        pergunta: () => this.taskQuestion(t, tasks, problem.motivo, housekeeper),
      })
    }
  }

  private summarizeWeek(ws: Workspace, housekeeper: Agent | null) {
    const when = (e: { criadoEm: number; dados: Record<string, unknown> } | undefined) =>
      e ? (typeof e.dados.em === 'number' ? e.dados.em : e.criadoEm) : undefined
    const start =
      when(this.d.db.events(ws.id, 1, { tipo: 'zeladoria.resumo' })[0]) ??
      when(this.d.db.events(ws.id, 1, { tipo: 'zeladoria.zelador' })[0])
    if (!start || this.agora - start < SUMMARY_EVERY_MS) return
    const person = this.recipient(ws, housekeeper)
    const text = weekSummary(
      this.d.db.events(ws.id, 500, { tipo: 'zeladoria.', desde: start }),
      this.achados.open(ws.id),
      this.languageFor(person),
    )
    if (!text || !housekeeper || !person) return
    this.d.posta(this.d.direta(ws.id, person, housekeeper).id, housekeeper, text)
    this.d.db.register({
      workspaceId: ws.id,
      tipo: 'zeladoria.resumo',
      atorTipo: 'agent',
      atorId: housekeeper.id,
      resumo: `${housekeeper.nome} sent the weekly summary`,
      dados: { pessoaId: person, em: this.agora },
    })
  }

  private async taskQuestion(t: Task, tasks: Task[], reason: string, housekeeper: Agent | null) {
    const { t: text } = this.textsFor(this.recipient(this.d.db.workspace(t.workspaceId), housekeeper))
    const base = text('housekeeping.question.base', {
      number: t.numero,
      title: t.titulo.slice(0, 80),
      reason,
    })
    const plain = `${base} ${text('housekeeping.question.what')}`
    const candidate = candidatesForReplacement(t, tasks, this.agora)
    if (!housekeeper || !this.d.julga || housekeeper.provedor === 'demo' || !candidate.length) return plain
    const response = await this.d
      .julga(housekeeper, REPLACED_SYSTEM, judgmentRequest(t, candidate))
      .catch(() => '')
    const j = readJudgment(
      response,
      candidate.map((c) => c.numero),
    )
    const other = j ? candidate.find((c) => c.numero === j.substituidaPor) : null
    if (!j || !other) return plain
    const replaced = text(
      j.porque ? 'housekeeping.question.replacedBecause' : 'housekeeping.question.replaced',
      { number: other.numero, title: other.titulo.slice(0, 80), why: j.porque.replace(/\.$/, '') },
    )
    return [
      base,
      replaced,
      text('housekeeping.question.discontinue'),
      text('housekeeping.question.what'),
    ].join(' ')
  }

  private async housekeepCopies(
    ws: Workspace,
    agent: Agent,
    housekeeper: Agent | null,
    r: HousekeepingSummary,
  ) {
    const list = await this.d.roda(agent, COPY_SCRIPT).catch(() => null)
    if (!list || list.codigo !== 0) return
    const copies = readCopies(list.saida)
    const seen = new Set(copies.map((c) => `copia:${agent.id}:${c.pasta}`))
    for (const a of this.achados.open(ws.id))
      if (a.tipo === 'pending_copy' && a.agenteId === agent.id && !seen.has(a.chave)) {
        this.achados.change(a.id, { estado: 'resolved' })
        r.resolvidos++
      }
    const t0 = this.agora
    for (const c of copies) {
      const key = `copia:${agent.id}:${c.pasta}`
      const exec = this.achados.runByPrefix(agent.id, copyPrefix(c.pasta))
      const task = exec?.tarefaId ? this.d.db.task(exec.tarefaId) : null
      const before = this.achados.byKey(ws.id, key)
      const destination = copyDestination(c, exec, task, t0)
      const discontinued =
        (before?.decisao === 'discontinue' && before.estado !== 'resolved') ||
        (task ? this.achados.byKey(ws.id, `tarefa:${task.id}`)?.decisao === 'discontinue' : false)
      if (destination !== 'manter' && discontinued && c.git) {
        if (await this.clear(agent, c, true)) {
          r.guardadas.push(c.pasta)
          if (before) this.achados.change(before.id, { estado: 'resolved' })
        }
        continue
      }
      if (destination === 'guardar') {
        if (await this.clear(agent, c, true)) {
          r.guardadas.push(c.pasta)
          if (before && before.estado !== 'resolved') this.achados.change(before.id, { estado: 'resolved' })
        }
        continue
      }
      if (destination === 'remover') {
        if (await this.clear(agent, c, false)) {
          r.removidas.push(c.pasta)
          if (before && before.estado !== 'resolved') this.achados.change(before.id, { estado: 'resolved' })
        }
        continue
      }
      if (destination === 'manter') {
        if (before && before.estado !== 'resolved') {
          this.achados.change(before.id, { estado: 'resolved' })
          r.resolvidos++
        }
        continue
      }
      const { t: text } = this.textsFor(agent.responsavelId ?? housekeeper?.responsavelId ?? null)
      const reason = text('housekeeping.copy.reason', { folder: c.pasta })
      const finding =
        before && before.estado !== 'resolved'
          ? before
          : this.achados.doOpen({
              workspaceId: ws.id,
              tipo: 'pending_copy',
              chave: key,
              tarefaId: task?.id ?? null,
              agenteId: agent.id,
              pasta: c.pasta,
              motivo: reason,
            })
      await this.advance(finding, reason, housekeeper, r, {
        cutuca:
          !agent.pausado && !agent.arquivado
            ? () =>
                this.d.recebe({
                  workspaceId: ws.id,
                  agenteId: agent.id,
                  tipo: 'routine',
                  chave: `zeladoria:${finding.id}:${t0}`,
                  texto: copyNote(c),
                  titulo: `${text('housekeeping.role')}: ${c.pasta}`.slice(0, 80),
                })
            : null,
        pessoa: () => agent.responsavelId ?? housekeeper?.responsavelId ?? null,
        pergunta: text(task ? 'housekeeping.copy.questionTask' : 'housekeeping.copy.question', {
          folder: c.pasta,
          name: agent.nome,
          number: task?.numero ?? '',
        }),
      })
    }
  }

  private async tidy(ws: Workspace, r: HousekeepingSummary) {
    const byDisk = new Map<string, Agent>()
    for (const a of this.d.db.agents(ws.id))
      if ((a.acessos.comandos ?? 'nenhum') !== 'nenhum' && !byDisk.has(a.maquinaId ?? 'servidor'))
        byDisk.set(a.maquinaId ?? 'servidor', a)
    for (const [disk, agent] of byDisk) {
      if (this.agora - (this.arrumado.get(disk) ?? 0) < TIDY_EVERY_MS) continue
      const output = await this.d.roda(agent, SCRIPT_TIDY).catch(() => null)
      if (!output || output.codigo !== 0) continue
      this.arrumado.set(disk, this.agora)
      const a = readTidying(output.saida)
      r.ramos.push(...a.ramos)
      r.clones.push(...a.clones)
    }
  }

  private async measure(ws: Workspace, agent: Agent, r: HousekeepingSummary) {
    const before = this.achados.measurement(agent.id)
    if (before && this.agora - before.medidoEm < MEASURE_EVERY_MS) return
    const output = await this.d.roda(agent, SPACE_SCRIPT).catch(() => null)
    const space = output?.codigo === 0 ? readSpace(output.saida) : null
    if (!space) return
    this.achados.saveMeasurement(ws.id, {
      agenteId: agent.id,
      maquinaId: agent.maquinaId,
      ...space,
      medidoEm: this.agora,
    })
    r.medidas++
  }

  private languageFor(personId: Id | null) {
    return screenLanguage(personId ? this.d.db.person(personId)?.idioma : null)
  }

  private textsFor(personId: Id | null) {
    return coreTranslator(this.languageFor(personId))
  }

  private recipient(ws: Workspace | null, housekeeper: Agent | null, preferred: Id | null = null) {
    if (!housekeeper || !ws) return null
    const members = new Set(this.d.db.members(ws.id).map((m) => m.id))
    return [preferred, housekeeper.responsavelId].find((p): p is Id => Boolean(p && members.has(p))) ?? null
  }

  private notice(
    ws: Workspace,
    housekeeper: Agent | null,
    a: HousekeepingFinding,
    text: string,
    interval: number,
    r: HousekeepingSummary,
  ) {
    const t0 = this.agora
    if (a.estado === 'nudged' && (a.ate ?? 0) > t0) return
    const person = this.recipient(ws, housekeeper)
    if (!housekeeper || !person) return
    this.d.posta(this.d.direta(ws.id, person, housekeeper).id, housekeeper, text)
    this.achados.change(a.id, { estado: 'nudged', ate: t0 + interval })
    r.avisos++
  }

  private resolve(ws: Workspace, key: string, r: HousekeepingSummary) {
    const a = this.achados.byKey(ws.id, key)
    if (!a || a.estado === 'resolved') return
    this.achados.change(a.id, { estado: 'resolved' })
    r.resolvidos++
  }

  private openOrFollow(
    ws: Workspace,
    key: string,
    d: Pick<HousekeepingFinding, 'tipo' | 'agenteId' | 'motivo'>,
  ) {
    const before = this.achados.byKey(ws.id, key)
    if (before && before.estado !== 'resolved') return before
    return this.achados.doOpen({ workspaceId: ws.id, chave: key, tarefaId: null, pasta: null, ...d })
  }

  private housekeepDisk(ws: Workspace, housekeeper: Agent | null, r: HousekeepingSummary) {
    const agents = new Map(this.d.db.agents(ws.id, true).map((a) => [a.id, a]))
    const byDisk = new Map<string, FolderMeasurement[]>()
    for (const m of this.achados.measurements(ws.id)) {
      const k = m.maquinaId ?? 'servidor'
      byDisk.set(k, [...(byDisk.get(k) ?? []), m])
    }
    for (const [disk, measures] of byDisk) {
      const key = `disco:${disk}`
      const recent = measures.reduce((x, y) => (y.medidoEm > x.medidoEm ? y : x))
      if (!lowDisk(recent)) {
        this.resolve(ws, key, r)
        continue
      }
      const machine = disk === 'servidor' ? null : (this.d.db.machine(disk)?.nome ?? null)
      const name = disk === 'servidor' ? 'this server' : (machine ?? 'a machine')
      const { t } = this.textsFor(this.recipient(ws, housekeeper))
      const larger = [...measures]
        .sort((x, y) => y.pastaKb - x.pastaKb)
        .slice(0, 3)
        .map(
          (m) =>
            `${agents.get(m.agenteId)?.nome ?? t('housekeeping.disk.anAgent')}, ${readableSpace(m.pastaKb)}${
              m.trabalhosKb
                ? ` (${t('housekeeping.disk.inCopies', { tamanho: readableSpace(m.trabalhosKb) })})`
                : ''
            }`,
        )
      const shared = Math.max(...measures.map((m) => m.compartilhadaKb))
      const percent = Math.round((recent.livreKb / recent.totalKb) * 100)
      const reason = `the disk of ${name} has ${readableSpace(recent.livreKb)} free (${percent}%)`
      const a = this.openOrFollow(ws, key, { tipo: 'tight_disk', agenteId: null, motivo: reason })
      this.notice(
        ws,
        housekeeper,
        a,
        [
          t(
            disk === 'servidor'
              ? 'housekeeping.disk.freeServer'
              : machine
                ? 'housekeeping.disk.free'
                : 'housekeeping.disk.freeUnnamed',
            { disco: machine ?? '', livre: readableSpace(recent.livreKb), pct: percent },
          ),
          t('housekeeping.disk.larger', {
            lista: [
              ...larger,
              ...(shared ? [t('housekeeping.disk.shared', { tamanho: readableSpace(shared) })] : []),
            ].join('; '),
          }),
          t('housekeeping.disk.rest'),
        ].join('\n'),
        DISK_NOTICE_MS,
        r,
      )
    }
  }

  private housekeepBrain(ws: Workspace, housekeeper: Agent | null, r: HousekeepingSummary) {
    const health = healthOf(this.d.db.pages(ws.id), ws.ajustes.cerebro, this.agora)
    const { t, plural } = this.textsFor(this.recipient(ws, housekeeper))
    const parts = [
      health.vencidas.length ? plural('housekeeping.brain.expired', health.vencidas.length) : '',
      health.quebrados.length ? plural('housekeeping.brain.broken', health.quebrados.length) : '',
      health.vazias.length ? plural('housekeeping.brain.empty', health.vazias.length) : '',
    ].filter(Boolean)
    if (!parts.length) return this.resolve(ws, 'brain', r)
    const reason = t('housekeeping.brain.reason', { lista: parts.join(', ') })
    const a = this.openOrFollow(ws, 'brain', { tipo: 'brain', agenteId: null, motivo: reason })
    this.notice(
      ws,
      housekeeper,
      a,
      t('housekeeping.brain.notice', { lista: parts.join(', ') }),
      BRAIN_NOTICE_MS,
      r,
    )
  }

  private async housekeepArchived(ws: Workspace, housekeeper: Agent | null, r: HousekeepingSummary) {
    const t0 = this.agora
    for (const agent of this.d.db.agents(ws.id, true)) {
      const key = `pasta:${agent.id}`
      const measure = this.achados.measurement(agent.id)
      const stopped = agent.arquivado && t0 - agent.estadoDesde >= ARCHIVED_AGO_MS
      if (!stopped || !measure || measure.pastaKb < 1024) {
        this.resolve(ws, key, r)
        continue
      }
      const before = this.achados.byKey(ws.id, key)
      if (before?.decisao === 'discontinue' && before.estado === 'asked') {
        const done = await this.d.roda(agent, COMMAND_DELETE_FOLDER).catch(() => null)
        if (done?.codigo === 0) {
          this.achados.forgetMeasurement(agent.id)
          this.achados.change(before.id, { estado: 'resolved' })
          r.apagadas.push(agent.nome)
        }
        continue
      }
      const days = Math.round((t0 - agent.estadoDesde) / (24 * 60 * 60_000))
      const { t: text, plural } = this.textsFor(agent.responsavelId ?? housekeeper?.responsavelId ?? null)
      const reason = plural('housekeeping.archived.reason', days, {
        name: agent.nome,
        size: readableSpace(measure.pastaKb),
      })
      const a = this.openOrFollow(ws, key, { tipo: 'archived_folder', agenteId: agent.id, motivo: reason })
      await this.advance(a, reason, housekeeper, r, {
        cutuca: null,
        pessoa: () => agent.responsavelId,
        pergunta: text('housekeeping.archived.question', { reason }),
      })
    }
  }

  private async clear(agent: Agent, c: FolderCopy, save: boolean) {
    const r = await this.d
      .roda(agent, save ? commandSaveAndRemove(c.pasta) : commandRemove(c.pasta))
      .catch(() => null)
    return r?.codigo === 0
  }

  private followWaiting(a: HousekeepingFinding, t: Pick<Task, 'estado' | 'arquivada'>) {
    return a.tipo === 'stalled_task' && a.estado === 'nudged' && t.estado === 'doing' && !t.arquivada
  }

  private goesNudge(a: HousekeepingFinding, t0: number) {
    return a.estado === 'open' || (a.estado === 'snoozed' && (a.ate ?? 0) <= t0)
  }

  private async advance(
    a: HousekeepingFinding,
    reason: string,
    housekeeper: Agent | null,
    r: HousekeepingSummary,
    as: { cutuca: (() => void) | null; pessoa: () => Id | null; pergunta: Question },
  ) {
    const t0 = this.agora
    let state = a.estado
    if (state === 'snoozed' || state === 'nudged') {
      if ((a.ate ?? 0) > t0) return
      state = a.estado === 'snoozed' ? 'open' : 'asked'
      if (state === 'asked') return this.question(a, reason, housekeeper, as, r)
    }
    if (state !== 'open') return
    if (a.tipo !== 'forgotten_task' && as.cutuca) {
      as.cutuca()
      this.achados.change(a.id, { estado: 'nudged', motivo: reason, ate: t0 + AGENT_DEADLINE_MS })
      r.cutucados++
      return
    }
    await this.question(a, reason, housekeeper, as, r)
  }

  private async question(
    a: HousekeepingFinding,
    reason: string,
    housekeeper: Agent | null,
    as: { pessoa: () => Id | null; pergunta: Question },
    r: HousekeepingSummary,
  ) {
    if (!housekeeper || housekeeper.pausado) return
    const members = new Set(this.d.db.members(a.workspaceId).map((m) => m.id))
    const person = [as.pessoa(), housekeeper.responsavelId].find((p): p is Id => Boolean(p && members.has(p)))
    if (!person) return
    const text = typeof as.pergunta === 'string' ? as.pergunta : await as.pergunta()
    const conversation = this.d.direta(a.workspaceId, person, housekeeper)
    this.d.recebe({
      workspaceId: a.workspaceId,
      agenteId: housekeeper.id,
      tipo: 'routine',
      chave: `zeladoria:${a.id}:pergunta:${this.agora}`,
      conversaId: conversation.id,
      pessoaId: person,
      texto: requestOnHousekeeper(a.id, text, housekeepingOptions(this.languageFor(person))),
      titulo: this.textsFor(person).t('housekeeping.role'),
    })
    this.achados.change(a.id, { estado: 'asked', motivo: reason, pergunta: text, ate: null })
    r.perguntados++
  }
}

export function applyDecision(
  d: Pick<DepsHousekeeping, 'db' | 'recebe'> & { agora?: number },
  a: HousekeepingFinding,
  decision: HousekeepingDecision,
  who: { pessoaId: Id | null; agenteId: Id },
): string {
  const t0 = d.agora ?? Date.now()
  const findings = new HousekeepingTable(d.db)
  const task: Task | null = a.tarefaId ? d.db.task(a.tarefaId) : null
  const agent = a.agenteId ? d.db.agent(a.agenteId) : null
  const personName = who.pessoaId ? (d.db.person(who.pessoaId)?.nome ?? 'a person') : 'a person'
  d.db.register({
    workspaceId: a.workspaceId,
    tipo: 'zeladoria.decisao',
    atorTipo: 'agent',
    atorId: who.agenteId,
    resumo: `${personName} decided ${decision === 'later' ? 'to leave it for later' : decision}: ${a.motivo.slice(0, 120)}`,
    dados: { achadoId: a.id, decisao: decision, pessoaId: who.pessoaId },
  })
  if (decision === 'later') {
    findings.change(a.id, { estado: 'snoozed', decisao: decision, ate: t0 + POSTPONEMENT_MS })
    return 'Left for later: the housekeeping will not ask again for the next 2 weeks.'
  }
  if (decision === 'continue' && a.tipo === 'archived_folder') {
    findings.change(a.id, { estado: 'snoozed', decisao: decision, ate: t0 + KEEP_FOLDER_MS })
    return 'The folder stays. The housekeeping will ask again in 90 days.'
  }
  if (decision === 'continue') {
    findings.change(a.id, { estado: 'nudged', decisao: decision, ate: t0 + SLACK_CONTINUE_MS })
    if (agent && !agent.arquivado)
      d.recebe({
        workspaceId: a.workspaceId,
        agenteId: agent.id,
        tipo: a.tipo === 'pending_copy' ? 'routine' : 'task',
        chave: `zeladoria:${a.id}:continuar:${t0}`,
        tarefaId: a.tipo === 'pending_copy' ? null : (task?.id ?? null),
        conversaId: a.tipo === 'pending_copy' ? null : (task?.conversaId ?? null),
        pessoaId: who.pessoaId,
        texto:
          a.tipo === 'pending_copy'
            ? `${personName} wants you to save the work of the copy ${a.pasta}: commit and push (or open the PR) and then remove the copy with remover_copia.`
            : `${personName} wants you to continue task #${task?.numero ?? '?'} (${task?.titulo ?? ''}). Resume where you left off and finish.`,
        titulo: (task?.titulo ?? `Housekeeping: ${a.pasta ?? ''}`).slice(0, 80),
      })
    return agent ? `${agent.nome} received the request to continue.` : 'Marked to continue.'
  }
  if (task) {
    d.db.updateTask(task.id, { arquivada: true })
    d.db.commentTask(task.id, {
      autorTipo: 'agent',
      autorId: who.agenteId,
      texto: coreTranslator(screenLanguage(who.pessoaId ? d.db.person(who.pessoaId)?.idioma : null)).t(
        'housekeeping.discontinued',
        { name: personName },
      ),
    })
  }
  if (a.tipo === 'archived_folder') {
    findings.change(a.id, { estado: 'asked', decisao: decision })
    return `The folder of ${agent?.nome ?? 'the agent'} will be deleted on the next housekeeping pass.`
  }
  if (a.tipo === 'pending_copy') {
    findings.change(a.id, { estado: 'asked', decisao: decision })
    return `The copy ${a.pasta} will be kept in a commit on the local branch and removed on the next housekeeping pass.`
  }
  findings.change(a.id, { estado: 'resolved', decisao: decision })
  return task ? `Task #${task.numero} discontinued and removed from the board.` : 'Discontinued.'
}
