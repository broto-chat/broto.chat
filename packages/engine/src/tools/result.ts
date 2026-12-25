import type { Db } from '@broto/db'
import { dateTimeInTimezone, englishVocabulary, type Id, timezoneWhen } from '@broto/types'
import { mayTeach, routineLimit } from '../management/check'
import {
  describeCondition,
  MIN_PAGE_MINUTES,
  newHook,
  type PageCondition,
  type PageTarget,
  readPage,
  servedCondition,
} from '../watchers'
import { NUMBER_BY_THE_TASK, network, obj, str, type Tool, taskOf, text, timezoneOf } from './common'
import { inNameOf, wsOf } from './commonManagement'
import { NEEDS_SETTINGS } from './memory'

export function ofTask(db: Pick<Db, 'task'>, taskId: Id | null | undefined) {
  const t = taskId ? db.task(taskId) : null
  return t
    ? ` This belongs to task #${t.numero} (${t.titulo}): to tick an item, record progress or attach proof, send tarefa: ${t.numero}.`
    : ''
}

const MAX_JOBS = 3

const WORK_STATE: Record<string, string> = {
  na_fila: 'queued',
  rodando: 'working',
  esperando: 'waiting for an ok or another agent',
  pronta: 'finished',
  falhou: 'failed',
  parada: 'stopped',
}

const MAX_WATCHERS = 20

export const RESULT_ORDER = 6

export const resultTools: Tool[] = [
  {
    nome: 'registrar_progresso',
    grupo: 'tarefas',
    nivel: 'write',
    categoria: 'tarefas',
    descricao:
      'Writes in the task diary what was done and what comes next. Do it before ending a session: the next one starts by reading this, without the rest of the conversation.',
    parametros: obj(
      {
        texto: str('what got done, what is left, what the next session needs to know'),
        ...NUMBER_BY_THE_TASK,
      },
      ['texto'],
    ),
    risco: () => 'low',
    titulo: (_, t) => t('titulo.andamento.registrar'),
    async executa(ctx, a) {
      const t = taskOf(ctx, a)
      const line = text(a.texto).trim().slice(0, 1500)
      if (!line) throw new Error('nothing to record')
      const x = ctx.db.updateTask(t.id, { progresso: [...t.progresso, { em: Date.now(), texto: line }] })
      if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
      return 'Recorded.'
    },
  },
  {
    nome: 'agendar_retorno',
    grupo: 'tarefas',
    nivel: 'write',
    descricao:
      'Schedules a return: you go back to work on this subject in a few minutes, in this same conversation.',
    parametros: obj(
      {
        em_minutos: { type: 'number', description: 'in how many minutes' },
        motivo: str('what to do on return'),
      },
      ['em_minutos', 'motivo'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.retorno.marcar', { minutos: Number(a.em_minutos) || 60 }),
    async executa(ctx, a) {
      const minutes = Math.max(1, Math.min(60 * 24 * 30, Number(a.em_minutos) || 60))
      const when = Date.now() + minutes * 60_000
      if (!mayTeach(ctx.db, wsOf(ctx), ctx.agente.id, inNameOf(ctx))) throw new Error(NEEDS_SETTINGS)
      const r = ctx.db.createRoutine({
        workspaceId: ctx.agente.workspaceId,
        agenteId: ctx.agente.id,
        nome: `Return: ${text(a.motivo).slice(0, 60)}`,
        quando: 'once',
        instrucao: `${text(a.motivo)}${ofTask(ctx.db, ctx.execucao.tarefaId)}`,
        conversaId: ctx.execucao.conversaId,
        limitedTo: routineLimit(ctx.db, wsOf(ctx), inNameOf(ctx), ctx.agente.id),
        proximaEm: when,
      })
      ctx.avisa({ tipo: 'rotina', rotina: r })
      const hour = timezoneWhen(when, timezoneOf(ctx))
      return `I will be back ${/ (às|at) /.test(hour) ? hour : `at ${hour}`} (time zone ${timezoneOf(ctx)}).`
    },
  },
  {
    nome: 'voltar_quando',
    grupo: 'tarefas',
    nivel: 'write',
    descricao:
      'Schedules you to return to this conversation when something happens, without checking in a loop. ' +
      '"page": checks a page from time to time and returns when a text appears, disappears or when it ' +
      'changes (a deploy going live, a status, a price). "link": creates a unique address that, when someone or a ' +
      'system calls it (CI, payment or form webhook), wakes you here with what arrived. To return ' +
      'at a given time, use agendar_retorno; for the end of a process of yours, processo_iniciar already notifies you.',
    parametros: obj(
      {
        tipo: { type: 'string', enum: ['page', 'link'], description: 'what to watch' },
        motivo: str('what to do when it happens'),
        url: str('pagina: the https address'),
        condicao: {
          type: 'string',
          enum: ['appear', 'disappear', 'change'],
          description: 'pagina: return when the text appears, disappears, or when the page changes',
        },
        texto: str('pagina: the text to look for (for aparecer or sumir)'),
        a_cada_minutos: {
          type: 'number',
          description: 'pagina: how often to check; minimum 5, default 15',
        },
        repeat: {
          type: 'boolean',
          description: 'link: wake on every call until the deadline, not only the first',
        },
        prazo_horas: { type: 'number', description: 'how long to watch; default 72, maximum 720 (30 days)' },
      },
      ['tipo', 'motivo'],
    ),
    risco: () => 'low',
    titulo: (a, t) =>
      englishVocabulary('watchType', text(a.tipo)) === 'link'
        ? t('titulo.retorno.link')
        : t(
            `titulo.retorno.${(englishVocabulary('watchCondition', text(a.condicao)) || 'change') as PageCondition}`,
            {
              texto: text(a.texto),
              url: text(a.url)
                .replace(/^https?:\/\//, '')
                .slice(0, 50),
            },
          ),
    async executa(ctx, a) {
      const reason = text(a.motivo).trim().slice(0, 500)
      if (!reason) throw new Error('say what to do when it happens')
      if (!ctx.execucao.conversaId) throw new Error('this work is not in a conversation to return to')
      const active = ctx.db.agentWatchers(ctx.agente.id, true).filter((v) => v.tipo !== 'process')
      if (active.length >= MAX_WATCHERS)
        throw new Error(`you already have ${MAX_WATCHERS} active watches; cancel one with cancelar_vigia`)
      const hours = Math.max(1, Math.min(720, Number(a.prazo_horas) || 72))
      const base = {
        workspaceId: ctx.agente.workspaceId,
        agenteId: ctx.agente.id,
        conversaId: ctx.execucao.conversaId,
        threadId: ctx.execucao.threadId,
        pessoaId: ctx.execucao.pessoaId,
        motivo: reason,
        expiraEm: Date.now() + hours * 3_600_000,
      }
      const deadline = dateTimeInTimezone(base.expiraEm, timezoneOf(ctx))
      if (englishVocabulary('watchType', text(a.tipo)) === 'link') {
        if (!ctx.urlPublica) throw new Error('this server has no public address to receive calls')
        const g = newHook()
        ctx.db.createWatcher({
          ...base,
          tipo: 'hook',
          alvo: { repeat: (a.repeat ?? a.repetir) === true, chamadas: 0 },
          proximaEm: base.expiraEm,
          tokenHash: g.hash,
        })
        return (
          `Return link (valid until ${deadline}${(a.repeat ?? a.repetir) === true ? ', wakes on every call' : ', wakes on the first call'}):\n` +
          `${ctx.urlPublica.replace(/\/$/, '')}/api/hook/${g.token}\n` +
          'Accepts GET or POST; the body (up to 16 KB) reaches you. Give the link to whoever will call it; it will not be shown again.'
        )
      }
      const url = text(a.url).trim()
      if (!/^https?:\/\//.test(url)) throw new Error('use an http or https address')
      const condition = (englishVocabulary('watchCondition', text(a.condicao)) ||
        (text(a.texto) ? 'appear' : 'change')) as PageCondition
      if (!['appear', 'disappear', 'change'].includes(condition))
        throw new Error('condition: appear, disappear or change')
      const lookup = text(a.texto).trim().slice(0, 300)
      if (condition !== 'change' && !lookup) throw new Error('say the text that should appear or disappear')
      const aEach = Math.max(MIN_PAGE_MINUTES, Math.min(1440, Number(a.a_cada_minutos) || 15))
      const target: PageTarget = {
        url,
        condicao: condition,
        aCada: aEach,
        ...(lookup ? { texto: lookup } : {}),
      }
      const reading = await readPage(url, network(ctx), ctx.sinal)
      if (condition === 'change') target.hash = reading.hash
      else if (servedCondition(target, reading))
        return `"${lookup}" ${condition === 'appear' ? 'already appears' : 'already does not appear'} on the page now; I did not create the watch.`
      const v = ctx.db.createWatcher({
        ...base,
        tipo: 'page',
        alvo: { ...target },
        proximaEm: Date.now() + aEach * 60_000,
      })
      return `Watch ${v.id}: I check the page every ${aEach} min and return here ${describeCondition(target)}. Valid until ${deadline}.`
    },
  },
  {
    nome: 'ver_vigias',
    grupo: 'tarefas',
    nivel: 'read',
    descricao: 'Lists your active watches (pages, return links and processes), with the id and deadline.',
    parametros: obj({}),
    risco: () => 'low',
    titulo: (_, t) => t('titulo.vigia.ver'),
    async executa(ctx) {
      const list = ctx.db.agentWatchers(ctx.agente.id, true)
      if (!list.length) return 'You have no active watches.'
      return list
        .map((v) => {
          const o =
            v.tipo === 'page'
              ? `page ${String(v.alvo.url)} ${describeCondition(v.alvo as unknown as PageTarget)}`
              : v.tipo === 'hook'
                ? `return link (${Number(v.alvo.chamadas) || 0} calls)`
                : `process ${String(v.alvo.nome ?? v.alvo.processo)}`
          const until = dateTimeInTimezone(v.expiraEm, timezoneOf(ctx))
          return `${v.id} · ${o} · until ${until} · ${v.motivo.slice(0, 120)}`
        })
        .join('\n')
    },
  },
  {
    nome: 'cancelar_vigia',
    grupo: 'tarefas',
    nivel: 'write',
    descricao: 'Cancels one of your watches by id (from ver_vigias). A cancelled return link stops working.',
    parametros: obj({ id: str('the watch id') }, ['id']),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.vigia.cancelar', { id: text(a.id) }),
    async executa(ctx, a) {
      const v = ctx.db.watcher(text(a.id).trim())
      if (!v || v.agenteId !== ctx.agente.id) throw new Error('that watch does not exist')
      if (v.estado !== 'active') return `That watch is already ${v.estado}.`
      ctx.db.updateWatcher(v.id, { estado: 'canceled' })
      return 'Cancelled.'
    },
  },
  {
    nome: 'trabalhar_em_segundo_plano',
    grupo: 'tarefas',
    nivel: 'write',
    descricao:
      'Hands a long job to yourself, in the background: investigating logs, building or fixing a project, ' +
      'reviewing a lot of things, anything beyond a few steps. The conversation stays free (you answer ' +
      'other messages meanwhile) and the job report arrives here when it finishes. After ' +
      'calling it, say in one line what you will do and end your turn; do not check progress in a loop.',
    parametros: obj(
      {
        titulo: str('short job name, like "review yesterday errors"'),
        pedido: str(
          'what to do, with what matters from the conversation and what should come back in the report',
        ),
      },
      ['titulo', 'pedido'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.trabalho.segundoPlano', { titulo: text(a.titulo).slice(0, 60) }),
    async executa(ctx, a) {
      if (ctx.execucao.segundoPlano) throw new Error('you are already in a background job: do it right here')
      if (!ctx.execucao.conversaId) throw new Error('this work is not in a conversation to return to')
      const title = text(a.titulo).trim().replace(/\s+/g, ' ').slice(0, 80)
      const request = text(a.pedido).trim().slice(0, 8000)
      if (!title || !request) throw new Error('say the title and what to do')
      const active = ctx.db
        .agentJobs(ctx.agente.id, 20)
        .filter((x) => ['queued', 'running', 'waiting'].includes(x.estado))
      if (active.length >= MAX_JOBS)
        throw new Error(
          `you already have ${active.length} background jobs running; wait for one to finish or stop one with parar_trabalho`,
        )
      const x = ctx.db.createRun({
        workspaceId: ctx.agente.workspaceId,
        agenteId: ctx.agente.id,
        conversaId: ctx.execucao.conversaId,
        threadId: ctx.execucao.threadId,
        pessoaId: ctx.execucao.pessoaId,
        tarefaId: ctx.execucao.tarefaId,
        titulo: `Background: ${title}`,
        segundoPlano: true,
        pedido:
          `Background job: "${title}".\n${request}\n\n` +
          'You are in the background: the conversation goes on without you and whoever asked is doing other things. ' +
          'Go all the way without asking for confirmation at every step. Finish with the report, which is your answer in the ' +
          'conversation: what you found, what you did and what is left.',
      })
      ctx.db.register({
        workspaceId: ctx.agente.workspaceId,
        tipo: 'trabalho.iniciou',
        atorTipo: 'agent',
        atorId: ctx.agente.id,
        resumo: `${ctx.agente.nome} started in the background: ${title}`,
        dados: { execucaoId: x.id, origem: ctx.execucao.id },
      })
      ctx.enfileira(x)
      return `Job ${x.id} started in the background. The report arrives in this conversation when it finishes; say in one line what you will do and end your turn.`
    },
  },
  {
    nome: 'ver_trabalhos',
    grupo: 'tarefas',
    nivel: 'read',
    descricao: 'Lists your most recent background jobs, with the id and state.',
    parametros: obj({}),
    risco: () => 'low',
    titulo: (_, t) => t('titulo.trabalho.ver'),
    async executa(ctx) {
      const list = ctx.db.agentJobs(ctx.agente.id, 10)
      if (!list.length) return 'You have no background jobs.'
      return list
        .map(
          (x) =>
            `${x.id} · ${x.titulo.replace(/^(Segundo plano|Background): /, '')} · ${WORK_STATE[x.estado] ?? x.estado}`,
        )
        .join('\n')
    },
  },
  {
    nome: 'parar_trabalho',
    grupo: 'tarefas',
    nivel: 'write',
    descricao: 'Stops one of your background jobs by id (from ver_trabalhos).',
    parametros: obj({ id: str('the job id') }, ['id']),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.trabalho.parar', { id: text(a.id) }),
    async executa(ctx, a) {
      const x = ctx.db.getRun(text(a.id).trim())
      if (!x || x.agenteId !== ctx.agente.id || !x.segundoPlano) throw new Error('that job does not exist')
      if (x.id === ctx.execucao.id) throw new Error('to finish this job, just answer with the report')
      if (['ready', 'failed', 'stopped'].includes(x.estado))
        return `That job has already finished (${x.estado}).`
      if (!ctx.paraTrabalho) throw new Error('cannot stop from here')
      ctx.paraTrabalho(x.id)
      return 'Stopped.'
    },
  },
]
