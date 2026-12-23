import { extname } from 'node:path'
import {
  type Agente,
  dataHoraNoFuso,
  dataNoFuso,
  type Id,
  leEstados,
  type Tarefa,
  textoEmIngles,
} from '@broto/tipos'
import {
  type Contexto,
  entregaDoArquivo,
  type Ferramenta,
  fusoDe,
  guardaProva,
  obj,
  str,
  TAREFA_PELO_NUMERO,
  TIPOS_DE_IMAGEM,
  tarefaDa,
  texto,
} from './comum'

export function tarefaVisivel(
  t: Pick<Tarefa, 'agenteId'>,
  agente: Pick<Agente, 'id' | 'setorId'>,
  setorDoDono: (id: Id) => Id | null | undefined,
  principalId: Id | null,
) {
  if (agente.id === principalId || !t.agenteId || t.agenteId === agente.id) return true
  const setor = setorDoDono(t.agenteId)
  return !setor || setor === agente.setorId
}

function quadroDe(ctx: Contexto, arquivadas = false) {
  const ws = ctx.db.workspace(ctx.agente.workspaceId)
  const agentes = new Map(ctx.db.agentes(ctx.agente.workspaceId).map((a) => [a.id, a]))
  return ctx.db
    .tarefas(ctx.agente.workspaceId)
    .filter((t) => arquivadas || !t.arquivada)
    .filter((t) =>
      tarefaVisivel(t, ctx.agente, (id) => agentes.get(id)?.setorId, ws?.ajustes.principalId ?? null),
    )
}

const ESTADOS_TAREFA: Record<string, string> = {
  todo: 'to do',
  doing: 'doing',
  review: 'review',
  done: 'done',
}

const ORDEM_ESTADO = ['doing', 'review', 'todo', 'done']

const ORDEM_PRIORIDADE = ['high', 'normal', 'low']

export function linhaDoQuadro(t: Tarefa, dono: string, fuso: string) {
  const feitos = t.plano.filter((i) => i.feito).length
  return [
    `#${t.numero} [${ESTADOS_TAREFA[t.estado] ?? t.estado}] ${t.titulo.slice(0, 120)}`,
    `owner: ${dono}`,
    ...(t.prioridade !== 'normal' ? [`priority ${t.prioridade}`] : []),
    ...(t.prazo ? [`due ${dataNoFuso(t.prazo, fuso)}`] : []),
    ...(t.plano.length ? [`plan ${feitos}/${t.plano.length}`] : []),
    ...(t.arquivada ? ['archived'] : []),
  ].join(' · ')
}

const FORMATOS_DE_VIDEO = new Set(['webm', 'mp4', 'mov'])

export const ORDEM = 5

export const ferramentas: Ferramenta[] = [
  {
    nome: 'criar_tarefa',
    grupo: 'tarefas',
    nivel: 'escrever',
    descricao: 'Creates a task on the team board, optionally for an agent by name.',
    parametros: obj(
      { titulo: str('short title'), descricao: str('details'), agente: str('agent name, optional') },
      ['titulo'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Create task "${texto(a.titulo).slice(0, 60)}"`,
    async executa(ctx, a) {
      const alvo = a.agente ? ctx.db.agentePorNome(ctx.agente.workspaceId, texto(a.agente)) : null
      const t = ctx.db.criaTarefa({
        workspaceId: ctx.agente.workspaceId,
        titulo: texto(a.titulo),
        descricao: texto(a.descricao),
        agenteId: alvo?.id ?? null,
        conversaId: ctx.execucao.conversaId,
      })
      ctx.avisa({ tipo: 'tarefa', tarefa: t })
      return `Task #${t.numero} created${alvo ? ` for ${alvo.nome}` : ''}.`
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
    risco: () => 'baixo',
    titulo: (a) => `Comment on task #${Number(a.numero)}`,
    async executa(ctx, a) {
      const t = quadroDe(ctx, true).find((x) => x.numero === Number(a.numero))
      if (!t) throw new Error(`there is no task #${Number(a.numero)} that you can see`)
      const x = ctx.db.comentaTarefa(t.id, {
        autorTipo: 'agente',
        autorId: ctx.agente.id,
        texto: texto(a.texto),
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
    risco: () => 'baixo',
    titulo: () => 'View the task board',
    async executa(ctx, a) {
      const fuso = fusoDe(ctx)
      const nomes = new Map(ctx.db.agentes(ctx.agente.workspaceId).map((x) => [x.id, x.nome]))
      const estado = textoEmIngles('tasks.state', texto(a.estado).trim())
      if (estado && !ESTADOS_TAREFA[estado]) throw new Error('estado is todo, doing, review or done')
      const dono = texto(a.dono).trim().toLowerCase()
      const busca = texto(a.busca).trim().toLowerCase()
      const semDono = ['nobody', 'none', 'no owner', 'ninguém', 'ninguem', 'sem dono', 'nenhum'].includes(
        dono,
      )
      const todas = quadroDe(ctx, a.arquivadas === true)
      const lista = todas
        .filter((t) => !estado || t.estado === estado)
        .filter((t) =>
          !dono
            ? true
            : semDono
              ? !t.agenteId
              : dono === 'me' || dono === 'eu'
                ? t.agenteId === ctx.agente.id
                : (nomes.get(t.agenteId ?? '') ?? '').toLowerCase() === dono,
        )
        .filter((t) => !busca || `${t.titulo}\n${t.descricao}`.toLowerCase().includes(busca))
        .sort(
          (x, y) =>
            ORDEM_ESTADO.indexOf(x.estado) - ORDEM_ESTADO.indexOf(y.estado) ||
            ORDEM_PRIORIDADE.indexOf(x.prioridade) - ORDEM_PRIORIDADE.indexOf(y.prioridade) ||
            x.numero - y.numero,
        )
      if (!lista.length)
        return todas.length ? 'No task with that filter.' : 'The board has no tasks that you can see.'
      const MAX = 60
      const linhas = lista
        .slice(0, MAX)
        .map((t) => `- ${linhaDoQuadro(t, t.agenteId ? (nomes.get(t.agenteId) ?? '?') : 'nobody', fuso)}`)
      return [
        `${lista.length} task${lista.length === 1 ? '' : 's'}${lista.length > MAX ? ` (showing ${MAX}; filter to see the rest)` : ''}:`,
        ...linhas,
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
    risco: () => 'baixo',
    titulo: (a) => `Read task #${Number(a.numero)}`,
    async executa(ctx, a) {
      const t = quadroDe(ctx, true).find((x) => x.numero === Number(a.numero))
      if (!t) throw new Error(`there is no task #${Number(a.numero)} that you can see`)
      const fuso = fusoDe(ctx)
      const quem = (tipo: string, id: Id | null) =>
        (id && (tipo === 'agente' ? ctx.db.agente(id)?.nome : ctx.db.pessoa(id)?.nome)) || '?'
      const dono = t.agenteId ? quem('agente', t.agenteId) : 'nobody'
      const criou = t.criadaPor
        ? (ctx.db.pessoa(t.criadaPor)?.nome ?? ctx.db.agente(t.criadaPor)?.nome ?? '?')
        : '?'
      return [
        linhaDoQuadro(t, dono, fuso),
        `Created by ${criou} on ${dataHoraNoFuso(t.criadoEm, fuso)}; last changed on ${dataHoraNoFuso(t.atualizadoEm, fuso)}.`,
        t.descricao.trim() ? `Description:\n${t.descricao.trim().slice(0, 3000)}` : 'No description.',
        t.plano.length
          ? `Plan:\n${t.plano.map((i) => `- [${i.feito ? 'x' : ' '}] ${i.texto}${i.verificacao ? ` (checked: ${i.verificacao.slice(0, 160)})` : ''}`).join('\n')}`
          : '',
        t.progresso.length
          ? `Diary (the latest):\n${t.progresso
              .slice(-5)
              .map((p) => `- ${dataHoraNoFuso(p.em, fuso)}: ${p.texto.slice(0, 400)}`)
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
                  `- ${dataHoraNoFuso(c.em, fuso)}, ${quem(c.autorTipo, c.autorId)}: ${c.texto.slice(0, 500)}`,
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
    risco: () => 'baixo',
    titulo: (a) => `Change task #${Number(a.numero)}`,
    async executa(ctx, a) {
      const t = quadroDe(ctx, true).find((x) => x.numero === Number(a.numero))
      if (!t) throw new Error(`there is no task #${Number(a.numero)} that you can see`)
      const motivo = texto(a.motivo).trim()
      if (!motivo) throw new Error('say the reason for the change')
      const muda: Partial<Pick<Tarefa, 'estado' | 'agenteId' | 'prioridade' | 'arquivada'>> = {}
      const feito: string[] = []
      const estado = textoEmIngles('tasks.state', texto(a.estado).trim())
      if (estado) {
        if (!ESTADOS_TAREFA[estado]) throw new Error('estado is todo, doing, review or done')
        if (estado !== t.estado) {
          muda.estado = estado as Tarefa['estado']
          feito.push(`state: ${ESTADOS_TAREFA[t.estado]} → ${ESTADOS_TAREFA[estado]}`)
        }
      }
      const dono = texto(a.dono).trim()
      if (dono) {
        const ninguem = ['nobody', 'none', 'no owner', 'ninguém', 'ninguem', 'sem dono', 'nenhum'].includes(
          dono.toLowerCase(),
        )
        const alvo = ninguem ? null : ctx.db.agentePorNome(ctx.agente.workspaceId, dono)
        if (!ninguem && (!alvo || alvo.arquivado)) throw new Error(`there is no agent called ${dono}`)
        const novo = alvo?.id ?? null
        if (novo !== t.agenteId) {
          muda.agenteId = novo
          const antes = t.agenteId ? (ctx.db.agente(t.agenteId)?.nome ?? '?') : 'nobody'
          feito.push(`owner: ${antes} → ${alvo?.nome ?? 'nobody'}`)
        }
      }
      const prioridade = textoEmIngles('tasks.priority', texto(a.prioridade).trim())
      if (prioridade) {
        if (!ORDEM_PRIORIDADE.includes(prioridade)) throw new Error('prioridade is low, normal or high')
        if (prioridade !== t.prioridade) {
          muda.prioridade = prioridade as Tarefa['prioridade']
          feito.push(`priority: ${t.prioridade} → ${prioridade}`)
        }
      }
      if (a.arquivar === true && !t.arquivada) {
        muda.arquivada = true
        feito.push('archived')
      }
      if (!feito.length) return `Task #${t.numero} was already like that; nothing changed.`
      ctx.db.atualizaTarefa(t.id, muda)
      const x = ctx.db.comentaTarefa(t.id, {
        autorTipo: 'agente',
        autorId: ctx.agente.id,
        texto: `${feito.join('; ')}. Reason: ${motivo.slice(0, 300)}`,
      })
      if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
      return `Task #${t.numero}: ${feito.join('; ')}.`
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
        ...TAREFA_PELO_NUMERO,
      },
      ['itens'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Plan ${Array.isArray(a.itens) ? a.itens.length : 0} items`,
    async executa(ctx, a) {
      const t = tarefaDa(ctx, a)
      const itens = (Array.isArray(a.itens) ? a.itens : [])
        .map((x) => texto(x).trim())
        .filter(Boolean)
        .slice(0, 40)
      if (!itens.length) throw new Error('send at least one item')
      if (t.plano.length && a.substituir !== true)
        throw new Error(
          'this task already has a plan; carry on with marcar_item, or use substituir=true if the request changed',
        )
      const x = ctx.db.atualizaTarefa(t.id, {
        plano: itens.map((texto, i) => ({
          id: String(i + 1),
          texto: texto.slice(0, 300),
          feito: false,
          verificacao: '',
        })),
      })
      if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
      return `Plan saved with ${itens.length} items. Work on one item at a time.`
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
        ...TAREFA_PELO_NUMERO,
      },
      ['numero', 'verificacao'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Complete item ${Number(a.numero)}`,
    async executa(ctx, a) {
      const t = tarefaDa(ctx, a)
      const id = String(Number(a.numero))
      const item = t.plano.find((i) => i.id === id)
      if (!item) throw new Error(`the plan has no item ${id}`)
      const verificacao = texto(a.verificacao).trim()
      if (verificacao.length < 8) throw new Error('say how you checked that the item is done')
      const plano = t.plano.map((i) =>
        i.id === id ? { ...i, feito: true, verificacao: verificacao.slice(0, 500) } : i,
      )
      const x = ctx.db.atualizaTarefa(t.id, { plano })
      if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
      const falta = plano.filter((i) => !i.feito)
      return falta.length
        ? `Done. Next: ${falta[0]?.id}. ${falta[0]?.texto}`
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
        ...TAREFA_PELO_NUMERO,
      },
      ['titulo'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Attach the proof ${texto(a.titulo).slice(0, 60)}`,
    async executa(ctx, a) {
      const titulo = texto(a.titulo).trim().slice(0, 120)
      if (!titulo) throw new Error('say what the proof shows')
      const funcao = texto(a.funcao).trim().slice(0, 60) || undefined
      const dadas = ['caminho', 'estados', 'saida'].filter((k) => texto(a[k]).trim())
      if (dadas.length !== 1) throw new Error('send only one: caminho, estados or saida')
      tarefaDa(ctx, a)
      let t: ReturnType<typeof guardaProva>
      if (texto(a.caminho).trim()) {
        const caminho = texto(a.caminho).trim()
        const formato = extname(caminho).slice(1).toLowerCase()
        const video = FORMATOS_DE_VIDEO.has(formato)
        if (!video && !TIPOS_DE_IMAGEM[`.${formato}`])
          throw new Error(
            'a proof in a file is a screenshot (png, jpg, webp, gif) or a video (webm, mp4, mov)',
          )
        const e = await entregaDoArquivo(ctx, caminho, titulo)
        t = guardaProva(
          ctx,
          {
            tipo: video ? 'video' : 'imagem',
            titulo,
            entregaId: e.id,
            ...(funcao ? { funcao } : {}),
          },
          a,
        )
      } else if (texto(a.estados).trim()) {
        const { transicoes, erros } = leEstados(texto(a.estados))
        if (erros.length) throw new Error(erros.slice(0, 3).join('; '))
        if (transicoes.length < 2) throw new Error('a state diagram needs at least two transitions')
        t = guardaProva(
          ctx,
          {
            tipo: 'estados',
            titulo,
            texto: transicoes
              .map((x) => `${x.de} -> ${x.para}${x.acao ? `: ${x.acao}` : ''}`)
              .join('\n')
              .slice(0, 4000),
            ...(funcao ? { funcao } : {}),
          },
          a,
        )
      } else {
        t = guardaProva(
          ctx,
          {
            tipo: 'saida',
            titulo,
            texto: texto(a.saida).slice(-4000),
            ...(funcao ? { funcao } : {}),
          },
          a,
        )
      }
      return `Proof attached to task #${t.numero}: ${titulo}. The task has ${t.provas.length} proof(s).`
    },
  },
]
