import { extname } from 'node:path'
import {
  type Agent,
  dateInTimezone,
  dateTimeInTimezone,
  englishText,
  type Id,
  readStates,
  type Task,
} from '@broto/types'
import {
  type Context,
  fileDelivery,
  IMAGE_TYPES,
  NUMBER_BY_THE_TASK,
  obj,
  onceKey,
  saveProof,
  str,
  type Tool,
  taskOf,
  text,
  timezoneOf,
} from './common'

export function visibleTask(
  t: Pick<Task, 'agenteId'>,
  agent: Pick<Agent, 'id' | 'setorId'>,
  ownerDepartment: (id: Id) => Id | null | undefined,
  mainId: Id | null,
) {
  if (agent.id === mainId || !t.agenteId || t.agenteId === agent.id) return true
  const department = ownerDepartment(t.agenteId)
  return !department || department === agent.setorId
}

function boardOf(ctx: Context, archived = false) {
  const ws = ctx.db.workspace(ctx.agente.workspaceId)
  const agents = new Map(ctx.db.agents(ctx.agente.workspaceId).map((a) => [a.id, a]))
  return ctx.db
    .tasks(ctx.agente.workspaceId)
    .filter((t) => archived || !t.arquivada)
    .filter((t) =>
      visibleTask(t, ctx.agente, (id) => agents.get(id)?.setorId, ws?.ajustes.principalId ?? null),
    )
}

const TASK_STATES: Record<string, string> = {
  todo: 'to do',
  doing: 'doing',
  review: 'review',
  done: 'done',
}

const STATE_ORDER = ['doing', 'review', 'todo', 'done']

const PRIORITY_ORDER = ['high', 'normal', 'low']

export function boardLine(t: Task, owner: string, timezone: string) {
  const done = t.plano.filter((i) => i.feito).length
  return [
    `#${t.numero} [${TASK_STATES[t.estado] ?? t.estado}] ${t.titulo.slice(0, 120)}`,
    `owner: ${owner}`,
    ...(t.prioridade !== 'normal' ? [`priority ${t.prioridade}`] : []),
    ...(t.prazo ? [`due ${dateInTimezone(t.prazo, timezone)}`] : []),
    ...(t.plano.length ? [`plan ${done}/${t.plano.length}`] : []),
    ...(t.arquivada ? ['archived'] : []),
  ].join(' · ')
}

const VIDEO_FORMATS = new Set(['webm', 'mp4', 'mov'])

export const TASKS_ORDER = 5

export const tasksTools: Tool[] = [
  {
    nome: 'criar_tarefa',
    grupo: 'tarefas',
    nivel: 'escrever',
    descricao: 'Creates a task on the team board, optionally for an agent by name.',
    parametros: obj(
      { titulo: str('short title'), descricao: str('details'), agente: str('agent name, optional') },
      ['titulo'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.tarefa.criar', { titulo: text(a.titulo).slice(0, 60) }),
    async executa(ctx, a) {
      const target = a.agente ? ctx.db.agentByName(ctx.agente.workspaceId, text(a.agente)) : null
      const key = onceKey('task', target?.id ?? '', text(a.titulo), text(a.descricao))
      const before = ctx.db.runDone(ctx.execucao.id, key)
      const same = before ? ctx.db.task(before) : null
      if (same) return `Task #${same.numero} was already created in this run; nothing new was created.`
      const t = ctx.db.createTask({
        workspaceId: ctx.agente.workspaceId,
        titulo: text(a.titulo),
        descricao: text(a.descricao),
        agenteId: target?.id ?? null,
        conversaId: ctx.execucao.conversaId,
      })
      ctx.db.markRunDone(ctx.execucao.id, key, t.id)
      ctx.avisa({ tipo: 'tarefa', tarefa: t })
      return `Task #${t.numero} created${target ? ` for ${target.nome}` : ''}.`
    },
  },
  {
    nome: 'comentar_tarefa',
    grupo: 'tarefas',
    nivel: 'escrever',
    descricao: 'Leaves a comment on a board task (by number), for whoever follows it.',
    parametros: obj({ numero: { type: 'number', description: 'task number' }, texto: str('the comment') }, [
      'numero',
      'texto',
    ]),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.tarefa.comentar', { numero: Number(a.numero) }),
    async executa(ctx, a) {
      const t = boardOf(ctx, true).find((x) => x.numero === Number(a.numero))
      if (!t) throw new Error(`there is no task #${Number(a.numero)} that you can see`)
      const x = ctx.db.commentTask(t.id, {
        autorTipo: 'agent',
        autorId: ctx.agente.id,
        texto: text(a.texto),
      })
      if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
      return `Commented on task #${t.numero}.`
    },
  },
  {
    nome: 'ver_quadro',
    grupo: 'tarefas',
    nivel: 'ler',
    descricao:
      'Lists the tasks on the team board: number, state, title, owner, priority, due date and plan. Filter by state, by owner or by words. ' +
      'Use it before saying who handles what, before distributing work or before starting something that may already have an owner.',
    parametros: obj({
      estado: str('todo, doing, review or done; optional'),
      dono: str('agent name, "me" or "nobody"; optional'),
      busca: str('words in the title or description; optional'),
      arquivadas: { type: 'boolean', description: 'include archived ones' },
    }),
    risco: () => 'low',
    titulo: (_, t) => t('titulo.tarefa.quadro'),
    async executa(ctx, a) {
      const timezone = timezoneOf(ctx)
      const names = new Map(ctx.db.agents(ctx.agente.workspaceId).map((x) => [x.id, x.nome]))
      const state = englishText('tasks.state', text(a.estado).trim())
      if (state && !TASK_STATES[state]) throw new Error('estado is todo, doing, review or done')
      const owner = text(a.dono).trim().toLowerCase()
      const search = text(a.busca).trim().toLowerCase()
      const withoutOwner = [
        'nobody',
        'none',
        'no owner',
        'ninguém',
        'ninguem',
        'sem dono',
        'nenhum',
      ].includes(owner)
      const all = boardOf(ctx, a.arquivadas === true)
      const list = all
        .filter((t) => !state || t.estado === state)
        .filter((t) =>
          !owner
            ? true
            : withoutOwner
              ? !t.agenteId
              : owner === 'me' || owner === 'eu'
                ? t.agenteId === ctx.agente.id
                : (names.get(t.agenteId ?? '') ?? '').toLowerCase() === owner,
        )
        .filter((t) => !search || `${t.titulo}\n${t.descricao}`.toLowerCase().includes(search))
        .sort(
          (x, y) =>
            STATE_ORDER.indexOf(x.estado) - STATE_ORDER.indexOf(y.estado) ||
            PRIORITY_ORDER.indexOf(x.prioridade) - PRIORITY_ORDER.indexOf(y.prioridade) ||
            x.numero - y.numero,
        )
      if (!list.length)
        return all.length ? 'No task with that filter.' : 'The board has no tasks that you can see.'
      const MAX = 60
      const lines = list
        .slice(0, MAX)
        .map((t) => `- ${boardLine(t, t.agenteId ? (names.get(t.agenteId) ?? '?') : 'nobody', timezone)}`)
      return [
        `${list.length} task${list.length === 1 ? '' : 's'}${list.length > MAX ? ` (showing ${MAX}; filter to see the rest)` : ''}:`,
        ...lines,
        'Details of a task (description, plan, diary and comments): ler_tarefa with the number.',
      ].join('\n')
    },
  },
  {
    nome: 'ler_tarefa',
    grupo: 'tarefas',
    nivel: 'ler',
    descricao:
      'Reads a board task by number: description, owner, who created it, plan, diary, proofs and the latest comments.',
    parametros: obj({ numero: { type: 'number', description: 'task number' } }, ['numero']),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.tarefa.ler', { numero: Number(a.numero) }),
    async executa(ctx, a) {
      const t = boardOf(ctx, true).find((x) => x.numero === Number(a.numero))
      if (!t) throw new Error(`there is no task #${Number(a.numero)} that you can see`)
      const timezone = timezoneOf(ctx)
      const who = (type: string, id: Id | null) =>
        (id && (type === 'agent' ? ctx.db.agent(id)?.nome : ctx.db.person(id)?.nome)) || '?'
      const owner = t.agenteId ? who('agent', t.agenteId) : 'nobody'
      const created = t.criadaPor
        ? (ctx.db.person(t.criadaPor)?.nome ?? ctx.db.agent(t.criadaPor)?.nome ?? '?')
        : '?'
      return [
        boardLine(t, owner, timezone),
        `Created by ${created} on ${dateTimeInTimezone(t.criadoEm, timezone)}; last changed on ${dateTimeInTimezone(t.atualizadoEm, timezone)}.`,
        t.descricao.trim() ? `Description:\n${t.descricao.trim().slice(0, 3000)}` : 'No description.',
        t.plano.length
          ? `Plan:\n${t.plano.map((i) => `- [${i.feito ? 'x' : ' '}] ${i.texto}${i.verificacao ? ` (checked: ${i.verificacao.slice(0, 160)})` : ''}`).join('\n')}`
          : '',
        t.progresso.length
          ? `Diary (the latest):\n${t.progresso
              .slice(-5)
              .map((p) => `- ${dateTimeInTimezone(p.em, timezone)}: ${p.texto.slice(0, 400)}`)
              .join('\n')}`
          : '',
        t.provas.length
          ? `Proofs: ${t.provas
              .map((p) => p.titulo)
              .join('; ')
              .slice(0, 600)}`
          : '',
        t.comentarios.length
          ? `Comments (the latest):\n${t.comentarios
              .slice(-10)
              .map(
                (c) =>
                  `- ${dateTimeInTimezone(c.em, timezone)}, ${who(c.autorTipo, c.autorId)}: ${c.texto.slice(0, 500)}`,
              )
              .join('\n')}`
          : 'No comments.',
      ]
        .filter(Boolean)
        .join('\n\n')
    },
  },
  {
    nome: 'mover_tarefa',
    grupo: 'tarefas',
    nivel: 'escrever',
    categoria: 'tarefas',
    descricao:
      'Changes a board task by number: the state (todo, doing, review, done), the owner (agent name, or "nobody"), the priority (low, normal, high) ' +
      "or archives it (takes it off the board; nothing is deleted). Give the reason: it becomes a comment on the task. It does not start anyone's work: for that, call the owner.",
    parametros: obj(
      {
        numero: { type: 'number', description: 'task number' },
        estado: str('todo, doing, review or done; optional'),
        dono: str('agent name, or "nobody"; optional'),
        prioridade: str('low, normal or high; optional'),
        arquivar: { type: 'boolean', description: 'take it off the board (it stays in the archived ones)' },
        motivo: str('why it changes, in one sentence'),
      },
      ['numero', 'motivo'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.tarefa.mudar', { numero: Number(a.numero) }),
    async executa(ctx, a) {
      const t = boardOf(ctx, true).find((x) => x.numero === Number(a.numero))
      if (!t) throw new Error(`there is no task #${Number(a.numero)} that you can see`)
      const reason = text(a.motivo).trim()
      if (!reason) throw new Error('say the reason for the change')
      const change: Partial<Pick<Task, 'estado' | 'agenteId' | 'prioridade' | 'arquivada'>> = {}
      const done: string[] = []
      const state = englishText('tasks.state', text(a.estado).trim())
      if (state) {
        if (!TASK_STATES[state]) throw new Error('estado is todo, doing, review or done')
        if (state !== t.estado) {
          change.estado = state as Task['estado']
          done.push(`state: ${TASK_STATES[t.estado]} → ${TASK_STATES[state]}`)
        }
      }
      const owner = text(a.dono).trim()
      if (owner) {
        const nobody = ['nobody', 'none', 'no owner', 'ninguém', 'ninguem', 'sem dono', 'nenhum'].includes(
          owner.toLowerCase(),
        )
        const target = nobody ? null : ctx.db.agentByName(ctx.agente.workspaceId, owner)
        if (!nobody && (!target || target.arquivado)) throw new Error(`there is no agent called ${owner}`)
        const fresh = target?.id ?? null
        if (fresh !== t.agenteId) {
          change.agenteId = fresh
          const before = t.agenteId ? (ctx.db.agent(t.agenteId)?.nome ?? '?') : 'nobody'
          done.push(`owner: ${before} → ${target?.nome ?? 'nobody'}`)
        }
      }
      const priority = englishText('tasks.priority', text(a.prioridade).trim())
      if (priority) {
        if (!PRIORITY_ORDER.includes(priority)) throw new Error('prioridade is low, normal or high')
        if (priority !== t.prioridade) {
          change.prioridade = priority as Task['prioridade']
          done.push(`priority: ${t.prioridade} → ${priority}`)
        }
      }
      if (a.arquivar === true && !t.arquivada) {
        change.arquivada = true
        done.push('archived')
      }
      if (!done.length) return `Task #${t.numero} was already like that; nothing changed.`
      ctx.db.updateTask(t.id, change)
      const x = ctx.db.commentTask(t.id, {
        autorTipo: 'agent',
        autorId: ctx.agente.id,
        texto: `${done.join('; ')}. Reason: ${reason.slice(0, 300)}`,
      })
      if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
      return `Task #${t.numero}: ${done.join('; ')}.`
    },
  },
  {
    nome: 'planejar',
    grupo: 'tarefas',
    nivel: 'escrever',
    categoria: 'tarefas',
    descricao:
      'On a long task, writes the plan: small, verifiable items, in order. It is saved on the task, and the next session resumes from it. ' +
      'A plan already under way is not replaced: use substituir=true only if the person changed the request.',
    parametros: obj(
      {
        itens: { type: 'array', items: { type: 'string' }, description: 'the items, first to last' },
        substituir: { type: 'boolean', description: 'replace a plan that already exists' },
        ...NUMBER_BY_THE_TASK,
      },
      ['itens'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.tarefa.planejar', { n: Array.isArray(a.itens) ? a.itens.length : 0 }),
    async executa(ctx, a) {
      const t = taskOf(ctx, a)
      const items = (Array.isArray(a.itens) ? a.itens : [])
        .map((x) => text(x).trim())
        .filter(Boolean)
        .slice(0, 40)
      if (!items.length) throw new Error('send at least one item')
      if (t.plano.length && a.substituir !== true)
        throw new Error(
          'this task already has a plan; carry on with marcar_item, or use substituir=true if the request changed',
        )
      const x = ctx.db.updateTask(t.id, {
        plano: items.map((text, i) => ({
          id: String(i + 1),
          texto: text.slice(0, 300),
          feito: false,
          verificacao: '',
        })),
      })
      if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
      return `Plan saved with ${items.length} items. Work on one item at a time.`
    },
  },
  {
    nome: 'marcar_item',
    grupo: 'tarefas',
    nivel: 'escrever',
    categoria: 'tarefas',
    descricao:
      'Marks a plan item as done. Only mark it after checking that it really works (ran, opened, the test passed), and say how you checked.',
    parametros: obj(
      {
        numero: { type: 'number', description: 'item number in the plan' },
        verificacao: str('how you checked it is done'),
        ...NUMBER_BY_THE_TASK,
      },
      ['numero', 'verificacao'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.tarefa.concluir', { numero: Number(a.numero) }),
    async executa(ctx, a) {
      const t = taskOf(ctx, a)
      const id = String(Number(a.numero))
      const item = t.plano.find((i) => i.id === id)
      if (!item) throw new Error(`the plan has no item ${id}`)
      const check = text(a.verificacao).trim()
      if (check.length < 8) throw new Error('say how you checked that the item is done')
      const plan = t.plano.map((i) =>
        i.id === id ? { ...i, feito: true, verificacao: check.slice(0, 500) } : i,
      )
      const x = ctx.db.updateTask(t.id, { plano: plan })
      if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
      const miss = plan.filter((i) => !i.feito)
      return miss.length
        ? `Done. Next: ${miss[0]?.id}. ${miss[0]?.texto}`
        : 'Done. All the plan items are complete.'
    },
  },
  {
    nome: 'anexar_prova',
    grupo: 'tarefas',
    nivel: 'escrever',
    categoria: 'tarefas',
    descricao:
      'Attaches to the task a proof that it works, for the review to look at before the code. Send one of three: ' +
      'caminho of a screenshot or video of the screen running (png, jpg, webp, gif, webm, mp4) in your folder; ' +
      'estados, the diagram from the user\'s point of view, one transition per line ("Empty list -> With items: add"); ' +
      'or saida, the result of a test or command. Say in funcao which function of the function map the proof shows, if the project has a map. ' +
      'Before putting the task in review, attach at least one proof.',
    parametros: obj(
      {
        titulo: str('what the proof shows, short'),
        caminho: str('screenshot or video in your folder'),
        estados: str('transitions, one per line: source -> target: action'),
        saida: str('test or command output'),
        funcao: str('id of the function in the function map'),
        ...NUMBER_BY_THE_TASK,
      },
      ['titulo'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.tarefa.prova', { titulo: text(a.titulo).slice(0, 60) }),
    async executa(ctx, a) {
      const title = text(a.titulo).trim().slice(0, 120)
      if (!title) throw new Error('say what the proof shows')
      const fn = text(a.funcao).trim().slice(0, 60) || undefined
      const given = ['caminho', 'estados', 'saida'].filter((k) => text(a[k]).trim())
      if (given.length !== 1) throw new Error('send only one: caminho, estados or saida')
      taskOf(ctx, a)
      let t: ReturnType<typeof saveProof>
      if (text(a.caminho).trim()) {
        const path = text(a.caminho).trim()
        const format = extname(path).slice(1).toLowerCase()
        const video = VIDEO_FORMATS.has(format)
        if (!video && !IMAGE_TYPES[`.${format}`])
          throw new Error(
            'a proof in a file is a screenshot (png, jpg, webp, gif) or a video (webm, mp4, mov)',
          )
        const e = await fileDelivery(ctx, path, title)
        t = saveProof(
          ctx,
          {
            tipo: video ? 'video' : 'imagem',
            titulo: title,
            entregaId: e.id,
            ...(fn ? { funcao: fn } : {}),
          },
          a,
        )
      } else if (text(a.estados).trim()) {
        const { transicoes, erros } = readStates(text(a.estados))
        if (erros.length) throw new Error(erros.slice(0, 3).join('; '))
        if (transicoes.length < 2) throw new Error('a state diagram needs at least two transitions')
        t = saveProof(
          ctx,
          {
            tipo: 'estados',
            titulo: title,
            texto: transicoes
              .map((x) => `${x.de} -> ${x.para}${x.acao ? `: ${x.acao}` : ''}`)
              .join('\n')
              .slice(0, 4000),
            ...(fn ? { funcao: fn } : {}),
          },
          a,
        )
      } else {
        t = saveProof(
          ctx,
          {
            tipo: 'saida',
            titulo: title,
            texto: text(a.saida).slice(-4000),
            ...(fn ? { funcao: fn } : {}),
          },
          a,
        )
      }
      return `Proof attached to task #${t.numero}: ${title}. The task has ${t.provas.length} proof(s).`
    },
  },
]
