import type { Banco } from '@broto/db'
import { dateTimeInTimezone, englishVocabulary, type Id, timezoneWhen } from '@broto/tipos'
import {
  type AlvoPagina,
  type CondicaoPagina,
  condicaoAtendida,
  descreveCondicao,
  lePagina,
  MIN_MINUTOS_PAGINA,
  novoGancho,
} from '../vigias'
import { type Ferramenta, fusoDe, obj, rede, str, TAREFA_PELO_NUMERO, tarefaDa, texto } from './comum'

export function daTarefa(db: Pick<Banco, 'tarefa'>, tarefaId: Id | null | undefined) {
  const t = tarefaId ? db.tarefa(tarefaId) : null
  return t
    ? ` This belongs to task #${t.numero} (${t.titulo}): to tick an item, record progress or attach proof, send tarefa: ${t.numero}.`
    : ''
}

const MAX_TRABALHOS = 3

const ESTADO_DO_TRABALHO: Record<string, string> = {
  na_fila: 'queued',
  rodando: 'working',
  esperando: 'waiting for an ok or another agent',
  pronta: 'finished',
  falhou: 'failed',
  parada: 'stopped',
}

const MAX_VIGIAS = 20

export const ORDEM = 6

export const ferramentas: Ferramenta[] = [
  {
    nome: 'registrar_progresso',
    grupo: 'tarefas',
    nivel: 'escrever',
    categoria: 'tarefas',
    descricao:
      'Writes in the task diary what was done and what comes next. Do it before ending a session: the next one starts by reading this, without the rest of the conversation.',
    parametros: obj(
      {
        texto: str('what got done, what is left, what the next session needs to know'),
        ...TAREFA_PELO_NUMERO,
      },
      ['texto'],
    ),
    risco: () => 'low',
    titulo: () => 'Record progress',
    async executa(ctx, a) {
      const t = tarefaDa(ctx, a)
      const linha = texto(a.texto).trim().slice(0, 1500)
      if (!linha) throw new Error('nothing to record')
      const x = ctx.db.atualizaTarefa(t.id, { progresso: [...t.progresso, { em: Date.now(), texto: linha }] })
      if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
      return 'Recorded.'
    },
  },
  {
    nome: 'agendar_retorno',
    grupo: 'tarefas',
    nivel: 'escrever',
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
    titulo: (a) => `Schedule a return in ${Number(a.em_minutos) || 60} min`,
    async executa(ctx, a) {
      const minutos = Math.max(1, Math.min(60 * 24 * 30, Number(a.em_minutos) || 60))
      const quando = Date.now() + minutos * 60_000
      const r = ctx.db.criaRotina({
        workspaceId: ctx.agente.workspaceId,
        agenteId: ctx.agente.id,
        nome: `Return: ${texto(a.motivo).slice(0, 60)}`,
        quando: 'once',
        instrucao: `${texto(a.motivo)}${daTarefa(ctx.db, ctx.execucao.tarefaId)}`,
        conversaId: ctx.execucao.conversaId,
        proximaEm: quando,
      })
      ctx.avisa({ tipo: 'rotina', rotina: r })
      const hora = timezoneWhen(quando, fusoDe(ctx))
      return `I will be back ${/ (às|at) /.test(hora) ? hora : `at ${hora}`} (time zone ${fusoDe(ctx)}).`
    },
  },
  {
    nome: 'voltar_quando',
    grupo: 'tarefas',
    nivel: 'escrever',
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
        repetir: {
          type: 'boolean',
          description: 'link: wake on every call until the deadline, not only the first',
        },
        prazo_horas: { type: 'number', description: 'how long to watch; default 72, maximum 720 (30 days)' },
      },
      ['tipo', 'motivo'],
    ),
    risco: () => 'low',
    titulo: (a) =>
      englishVocabulary('watchType', texto(a.tipo)) === 'link'
        ? 'Create a return link'
        : `Return ${descreveCondicao({ condicao: (englishVocabulary('watchCondition', texto(a.condicao)) || 'change') as CondicaoPagina, texto: texto(a.texto) })} on ${texto(
            a.url,
          )
            .replace(/^https?:\/\//, '')
            .slice(0, 50)}`,
    async executa(ctx, a) {
      const motivo = texto(a.motivo).trim().slice(0, 500)
      if (!motivo) throw new Error('say what to do when it happens')
      if (!ctx.execucao.conversaId) throw new Error('this work is not in a conversation to return to')
      const ativas = ctx.db.vigiasDoAgente(ctx.agente.id, true).filter((v) => v.tipo !== 'process')
      if (ativas.length >= MAX_VIGIAS)
        throw new Error(`you already have ${MAX_VIGIAS} active watches; cancel one with cancelar_vigia`)
      const horas = Math.max(1, Math.min(720, Number(a.prazo_horas) || 72))
      const base = {
        workspaceId: ctx.agente.workspaceId,
        agenteId: ctx.agente.id,
        conversaId: ctx.execucao.conversaId,
        threadId: ctx.execucao.threadId,
        pessoaId: ctx.execucao.pessoaId,
        motivo,
        expiraEm: Date.now() + horas * 3_600_000,
      }
      const prazo = dateTimeInTimezone(base.expiraEm, fusoDe(ctx))
      if (englishVocabulary('watchType', texto(a.tipo)) === 'link') {
        if (!ctx.urlPublica) throw new Error('this server has no public address to receive calls')
        const g = novoGancho()
        ctx.db.criaVigia({
          ...base,
          tipo: 'hook',
          alvo: { repetir: a.repetir === true, chamadas: 0 },
          proximaEm: base.expiraEm,
          tokenHash: g.hash,
        })
        return (
          `Return link (valid until ${prazo}${a.repetir === true ? ', wakes on every call' : ', wakes on the first call'}):\n` +
          `${ctx.urlPublica.replace(/\/$/, '')}/api/hook/${g.token}\n` +
          'Accepts GET or POST; the body (up to 16 KB) reaches you. Give the link to whoever will call it; it will not be shown again.'
        )
      }
      const url = texto(a.url).trim()
      if (!/^https?:\/\//.test(url)) throw new Error('use an http or https address')
      const condicao = (englishVocabulary('watchCondition', texto(a.condicao)) ||
        (texto(a.texto) ? 'appear' : 'change')) as CondicaoPagina
      if (!['appear', 'disappear', 'change'].includes(condicao))
        throw new Error('condition: appear, disappear or change')
      const procura = texto(a.texto).trim().slice(0, 300)
      if (condicao !== 'change' && !procura) throw new Error('say the text that should appear or disappear')
      const aCada = Math.max(MIN_MINUTOS_PAGINA, Math.min(1440, Number(a.a_cada_minutos) || 15))
      const alvo: AlvoPagina = { url, condicao, aCada, ...(procura ? { texto: procura } : {}) }
      const leitura = await lePagina(url, rede(ctx), ctx.sinal)
      if (condicao === 'change') alvo.hash = leitura.hash
      else if (condicaoAtendida(alvo, leitura))
        return `"${procura}" ${condicao === 'appear' ? 'already appears' : 'already does not appear'} on the page now; I did not create the watch.`
      const v = ctx.db.criaVigia({
        ...base,
        tipo: 'page',
        alvo: { ...alvo },
        proximaEm: Date.now() + aCada * 60_000,
      })
      return `Watch ${v.id}: I check the page every ${aCada} min and return here ${descreveCondicao(alvo)}. Valid until ${prazo}.`
    },
  },
  {
    nome: 'ver_vigias',
    grupo: 'tarefas',
    nivel: 'ler',
    descricao: 'Lists your active watches (pages, return links and processes), with the id and deadline.',
    parametros: obj({}),
    risco: () => 'low',
    titulo: () => 'View watches',
    async executa(ctx) {
      const lista = ctx.db.vigiasDoAgente(ctx.agente.id, true)
      if (!lista.length) return 'You have no active watches.'
      return lista
        .map((v) => {
          const o =
            v.tipo === 'page'
              ? `page ${String(v.alvo.url)} ${descreveCondicao(v.alvo as unknown as AlvoPagina)}`
              : v.tipo === 'hook'
                ? `return link (${Number(v.alvo.chamadas) || 0} calls)`
                : `process ${String(v.alvo.nome ?? v.alvo.processo)}`
          const ate = dateTimeInTimezone(v.expiraEm, fusoDe(ctx))
          return `${v.id} · ${o} · until ${ate} · ${v.motivo.slice(0, 120)}`
        })
        .join('\n')
    },
  },
  {
    nome: 'cancelar_vigia',
    grupo: 'tarefas',
    nivel: 'escrever',
    descricao: 'Cancels one of your watches by id (from ver_vigias). A cancelled return link stops working.',
    parametros: obj({ id: str('the watch id') }, ['id']),
    risco: () => 'low',
    titulo: (a) => `Cancel the watch ${texto(a.id)}`,
    async executa(ctx, a) {
      const v = ctx.db.vigia(texto(a.id).trim())
      if (!v || v.agenteId !== ctx.agente.id) throw new Error('that watch does not exist')
      if (v.estado !== 'active') return `That watch is already ${v.estado}.`
      ctx.db.atualizaVigia(v.id, { estado: 'canceled' })
      return 'Cancelled.'
    },
  },
  {
    nome: 'trabalhar_em_segundo_plano',
    grupo: 'tarefas',
    nivel: 'escrever',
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
    titulo: (a) => `Work in the background: ${texto(a.titulo).slice(0, 60)}`,
    async executa(ctx, a) {
      if (ctx.execucao.segundoPlano) throw new Error('you are already in a background job: do it right here')
      if (!ctx.execucao.conversaId) throw new Error('this work is not in a conversation to return to')
      const titulo = texto(a.titulo).trim().replace(/\s+/g, ' ').slice(0, 80)
      const pedido = texto(a.pedido).trim().slice(0, 8000)
      if (!titulo || !pedido) throw new Error('say the title and what to do')
      const ativos = ctx.db
        .trabalhosDoAgente(ctx.agente.id, 20)
        .filter((x) => ['queued', 'running', 'waiting'].includes(x.estado))
      if (ativos.length >= MAX_TRABALHOS)
        throw new Error(
          `you already have ${ativos.length} background jobs running; wait for one to finish or stop one with parar_trabalho`,
        )
      const x = ctx.db.criaExecucao({
        workspaceId: ctx.agente.workspaceId,
        agenteId: ctx.agente.id,
        conversaId: ctx.execucao.conversaId,
        threadId: ctx.execucao.threadId,
        pessoaId: ctx.execucao.pessoaId,
        tarefaId: ctx.execucao.tarefaId,
        titulo: `Background: ${titulo}`,
        segundoPlano: true,
        pedido:
          `Background job: "${titulo}".\n${pedido}\n\n` +
          'You are in the background: the conversation goes on without you and whoever asked is doing other things. ' +
          'Go all the way without asking for confirmation at every step. Finish with the report, which is your answer in the ' +
          'conversation: what you found, what you did and what is left.',
      })
      ctx.db.registra({
        workspaceId: ctx.agente.workspaceId,
        tipo: 'trabalho.iniciou',
        atorTipo: 'agent',
        atorId: ctx.agente.id,
        resumo: `${ctx.agente.nome} started in the background: ${titulo}`,
        dados: { execucaoId: x.id, origem: ctx.execucao.id },
      })
      ctx.enfileira(x)
      return `Job ${x.id} started in the background. The report arrives in this conversation when it finishes; say in one line what you will do and end your turn.`
    },
  },
  {
    nome: 'ver_trabalhos',
    grupo: 'tarefas',
    nivel: 'ler',
    descricao: 'Lists your most recent background jobs, with the id and state.',
    parametros: obj({}),
    risco: () => 'low',
    titulo: () => 'View background jobs',
    async executa(ctx) {
      const lista = ctx.db.trabalhosDoAgente(ctx.agente.id, 10)
      if (!lista.length) return 'You have no background jobs.'
      return lista
        .map(
          (x) =>
            `${x.id} · ${x.titulo.replace(/^(Segundo plano|Background): /, '')} · ${ESTADO_DO_TRABALHO[x.estado] ?? x.estado}`,
        )
        .join('\n')
    },
  },
  {
    nome: 'parar_trabalho',
    grupo: 'tarefas',
    nivel: 'escrever',
    descricao: 'Stops one of your background jobs by id (from ver_trabalhos).',
    parametros: obj({ id: str('the job id') }, ['id']),
    risco: () => 'low',
    titulo: (a) => `Stop the job ${texto(a.id)}`,
    async executa(ctx, a) {
      const x = ctx.db.execucao(texto(a.id).trim())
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
