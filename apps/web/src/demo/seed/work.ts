import type { Agent, Approval, Task } from '@broto/types'
import { createDelivery, createRoutine, createRun, createTask, setState } from '../criadores'
import { anda, finish, save } from '../run'
import {
  approvals,
  continuations,
  DAY,
  type DPerson,
  eu,
  events,
  HOUR,
  MIN,
  newId,
  queues,
  tasks,
  wait,
  ws,
} from '../state'
import type { seedConversations } from './conversations'
import type { seedProduct } from './product'
import type { seedTeam } from './teamPackage'

export function seedWork({
  ana,
  bia,
  caio,
  dAna,
  dBia,
  dLia,
  dMax,
  dTeo,
  geral,
  lancamento,
  m,
  marina,
  max,
  produto,
  rui,
  seiva,
  t0,
  teo,
}: ReturnType<typeof seedTeam> & ReturnType<typeof seedConversations> & ReturnType<typeof seedProduct>) {
  const tf = (title: string, state: Task['estado'], a: Agent | null, behind: number, description = '') => {
    const t = createTask({
      titulo: title,
      estado: state,
      agenteId: a?.id ?? null,
      descricao: description,
      criadoEm: t0 - behind,
      atualizadoEm: t0 - behind / 2,
    })
    return t
  }
  tf('Write the beta invitation', 'todo', max, 2 * DAY, 'Direct tone, 3 paragraphs, with the sign-up link.')
  Object.assign(tasks[tasks.length - 1] as Task, {
    prazo: new Date(t0 + 2 * DAY).setHours(0, 0, 0, 0),
    prioridade: 'high',
    comentarios: [
      {
        id: 'cm1',
        autorTipo: 'person',
        autorId: 'p-marina',
        texto: 'Use the tone from the sign-up page.',
        em: t0 - DAY,
      },
    ],
  })
  tf('Review the empty-screen texts', 'todo', null, DAY)
  tf(
    'Send button disappears behind the keyboard on the iPhone',
    'done',
    teo,
    7 * HOUR,
    'Steps: open a conversation on the iPhone 15, tap the composer, the button disappears.',
  )
  const board = tf(
    'Drag and drop on the task board',
    'doing',
    teo,
    30 * MIN,
    'With keyboard too. Run the tests before sending.',
  )
  Object.assign(board, {
    voltas: 2,
    plano: [
      {
        id: '1',
        texto: 'Read how the board stores the order',
        feito: true,
        verificacao: 'I read the code and the 4 board tests',
      },
      {
        id: '2',
        texto: 'Drag with the mouse between columns',
        feito: true,
        verificacao: 'I dragged 5 cards; the order stays the same after reloading',
      },
      { id: '3', texto: 'Move with the keyboard (space and arrows)', feito: false, verificacao: '' },
      { id: '4', texto: 'Run the tests and open the PR', feito: false, verificacao: '' },
    ],
    progresso: [
      { em: t0 - 40 * MIN, texto: 'Order saved by position; I read the board tests.' },
      { em: t0 - 12 * MIN, texto: 'Mouse drag done and checked. Keyboard and tests are missing.' },
    ],
  })
  tf('Compare competitor prices', 'doing', ana, 15 * MIN)
  tf('October cost report', 'review', rui, 3 * DAY)
  tf('Test the routines screen on mobile', 'todo', bia, 5 * HOUR)
  tf('Product meeting minutes', 'done', seiva, 5 * HOUR)
  const betaPlan = tf('Beta week plan', 'review', seiva, 3 * HOUR)
  Object.assign(betaPlan, {
    provas: [
      {
        id: 'pv-1',
        tipo: 'estados',
        titulo: "How the plan progresses, from the user's point of view",
        texto:
          'Draft -> In review: Seiva delivers\nIn review -> Approved: you approve\nIn review -> Draft: you ask for changes',
        em: t0 - 2 * HOUR,
      },
      {
        id: 'pv-2',
        tipo: 'saida',
        titulo: 'The project contract passed',
        texto: 'beta-plan · 4c1e9a2\n12 rules up to date\npassed  lint\npassed  tests',
        em: t0 - 2 * HOUR,
      },
    ],
  })

  const rt = (
    a: Agent,
    name: string,
    when: string,
    instruction: string,
    conversationId: string | null,
    last?: number,
  ) => {
    const r = createRoutine({
      agenteId: a.id,
      nome: name,
      quando: when,
      instrucao: instruction,
      conversaId: conversationId,
      criadoEm: t0 - 20 * DAY,
    })
    if (last) Object.assign(r, { ultimaEm: t0 - last, ultimoEstado: 'ready' })
    return r
  }
  rt(
    seiva,
    'Morning summary',
    '30 8 * * 1-5',
    'Summarize what moved since yesterday and what needs me today.',
    dLia.id,
    11 * HOUR,
  )
  rt(
    rui,
    'Weekly costs',
    '0 17 * * 5',
    'Add up the AI cost per agent and post it in #general.',
    geral.id,
    DAY + 5 * HOUR,
  )
  rt(
    bia,
    'Nightly mobile test',
    '0 22 * * *',
    'Open the main screens on mobile and record what broke.',
    dBia.id,
    20 * HOUR,
  )
  rt(ana, 'Competitor radar', '0 10 * * 1', 'Check news from Nimbo, Orbita and Construct.', produto.id)
  const disabled = rt(
    max,
    'Contact follow-up',
    '0 14 * * 2,4',
    'Remind me of contacts with no reply for 3 days.',
    dMax.id,
  )
  disabled.ativa = false
  disabled.proximaEm = null
  createRoutine({
    agenteId: max.id,
    nome: 'New contact on the website',
    quando: 'webhook',
    gatilho: 'webhook',
    token: 'k3J9qPz2vX8mR4tL6wYc1nB5',
    proximaEm: null,
    instrucao: 'Read the contact that came in from the website form and prepare a reply.',
    conversaId: lancamento.id,
    ultimaEm: t0 - 5 * HOUR,
    ultimoEstado: 'ready',
  })
  createRoutine({
    agenteId: seiva.id,
    nome: 'Follow-up: check whether Caio replied about the contract',
    quando: 'once',
    instrucao: 'Check whether Caio replied about the contract',
    conversaId: dLia.id,
    proximaEm: t0 + 3 * MIN,
  })

  const eTeo = createRun({
    agenteId: teo.id,
    pedido: 'Implement drag and drop on the task board and run the tests',
    titulo: 'Drag and drop on the board',
    conversaId: dTeo.id,
    tarefaId: board.id,
    criadoEm: t0 - 24 * MIN,
  })
  eTeo.estado = 'running'
  eTeo.passos = [
    { texto: 'I read Trabalho.tsx and the board style', estado: 'feito', em: t0 - 23 * MIN },
    { texto: 'I wrote the drag with the native API', estado: 'feito', em: t0 - 15 * MIN },
    { texto: 'Added the keyboard: arrows move the card', estado: 'rodando', em: t0 - 4 * MIN },
  ]
  teo.estado = 'working'
  teo.atividade = 'Added the keyboard: arrows move the card'
  teo.estadoDesde = t0 - 24 * MIN

  const eAna = createRun({
    agenteId: ana.id,
    pedido: "Pull Nimbo's current prices from their public API",
    titulo: 'Nimbo prices',
    conversaId: dAna.id,
    criadoEm: t0 - 11 * MIN,
  })
  eAna.estado = 'waiting'
  eAna.passos = [
    { texto: 'I found the API documentation', estado: 'feito', em: t0 - 11 * MIN },
    { texto: 'Call api.nimbo.dev/v1/planos', estado: 'esperando', em: t0 - 10 * MIN },
  ]
  const anaApp: Approval = {
    id: newId('ap'),
    workspaceId: ws.id,
    execucaoId: eAna.id,
    agenteId: ana.id,
    conversaId: dAna.id,
    ferramenta: 'chamar_api',
    argumentos: { url: 'https://api.nimbo.dev/v1/planos', metodo: 'GET' },
    titulo: 'Call api.nimbo.dev/v1/planos',
    resumo: 'GET https://api.nimbo.dev/v1/planos\nno body, no credentials',
    risco: 'medium',
    motivo: "Ana's careful mode (changes something)",
    liberavel: true,
    estado: 'pending',
    decididaPor: null,
    decididaEm: null,
    criadoEm: t0 - 10 * MIN,
  }
  approvals.push(anaApp)
  m(
    dAna.id,
    ana,
    'I found the public API. I am going to call an outside address, so I need your ok.',
    10 * MIN,
    {
      partes: [{ tipo: 'approval', aprovacaoId: anaApp.id }],
    },
  ).execucaoId = eAna.id
  ana.estado = 'waiting'
  ana.atividade = anaApp.titulo
  ana.estadoDesde = t0 - 10 * MIN

  const ev = (type: string, summary: string, behind: number, actor: DPerson | Agent) =>
    events.push({
      id: newId('ev'),
      workspaceId: ws.id,
      tipo: type,
      atorTipo: 'workspaceId' in actor ? 'agent' : 'person',
      atorId: actor.id,
      iniciador: 'workspaceId' in actor ? 'unrecorded' : 'person',
      iniciadorId: 'workspaceId' in actor ? null : actor.id,
      resumo: summary,
      dados: {},
      criadoEm: t0 - behind,
    })
  ev('aprovacao.pedida', 'Asked: Call api.nimbo.dev/v1/planos', 10 * MIN, ana)
  ev('tarefa.movida', 'Moved #4 to Doing', 24 * MIN, teo)
  ev('agente.alterado', "Changed Teo's access", 2 * HOUR, eu)
  ev('aprovacao.aprovada', 'Approved: Run bun test', 7 * HOUR, marina)
  ev('entrega.criada', 'Delivered Weekly AI costs', DAY + 5 * HOUR, rui)
  ev('rotina.alterada', 'Changed the schedule of Weekly costs', 2 * DAY, rui)
  ev('aprovacao.recusada', 'Declined: Delete dist/ folder', 3 * DAY, eu)
  ev('agente.criado', 'Created the agent Max', 6 * DAY, eu)
  ev('agente.criado', 'Created the agent Bia', 10 * DAY, marina)
  ev('pessoa.entrou', 'Caio Lima joined the workspace', 12 * DAY, caio)
  ev('segredo.salvo', 'Saved ANTHROPIC_API_KEY', 39 * DAY, eu)
  ev('workspace.criado', 'Created the workspace Broto Team', 40 * DAY, eu)
  events.sort((a, b) => b.criadoEm - a.criadoEm)

  setTimeout(async () => {
    const ok = await anda(eTeo, teo, ['I ran the board tests', 'I checked on mobile'])
    if (!ok) return
    const content =
      '# Drag and drop\n\nTeo · today\n\n- Cards drag between columns with the native API\n- Arrows move the card with the keyboard\n- The column highlights on hover\n\nTests: 36 passed, 0 failed.\n'
    const en = createDelivery(teo, 'notes/delivery-drag.md', 'Drag and drop on the board', content, eTeo.id)
    finish(
      eTeo,
      teo,
      'Done: the board accepts drag and drop, with keyboard too. All 36 tests passed. I left the task in review.',
      [
        {
          tipo: 'delivery',
          entregaId: en.id,
          titulo: en.titulo,
          formato: 'md',
          resumo: 'What changed on the board and the test results.',
        },
      ],
    )
  }, 9000)
  queues.set(teo.id, wait(16_000))
  queues.set(
    ana.id,
    new Promise<void>((end) => {
      continuations.set(eAna.id, async () => {
        continuations.delete(eAna.id)
        const approved = anaApp.estado === 'approved'
        save(eAna, {
          estado: 'running',
          passos: eAna.passos.map((p) =>
            p.estado === 'esperando' ? { ...p, estado: approved ? 'feito' : 'falhou' } : p,
          ),
        })
        setState(ana, 'working', approved ? 'Reading the API response' : 'Looking for another way')
        await wait(1600)
        finish(
          eAna,
          ana,
          approved
            ? "The API responded. Nimbo's current plans:\n\n- **Free**: 1 agent, 100 runs/month\n- **Team**: R$ 49 per person, unlimited agents\n- **Business**: on request, with SSO\n\nWant me to compare with our plan in the pricing document?"
            : 'All good, I did not call the API. I can read the public pricing page instead, if you prefer.',
          [],
        )
        end()
      })
    }),
  )
}
