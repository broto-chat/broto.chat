import type { Agent, Part, Participant, Run } from '@broto/types'
import {
  createConnection,
  createConversation,
  createDelivery,
  createMessage,
  createRun,
  disk,
  register,
} from '../criadores'
import { personUsage } from '../server'
import { DAY, type DPerson, deliveries, eu, HOUR, MIN, people, ws } from '../state'
import type { seedTeam } from './teamPackage'

export function seedConversations({ ana, bia, max, rui, seiva, t0, teo }: ReturnType<typeof seedTeam>) {
  const github = createConnection('github', { id: 'cx-github', criadoEm: t0 - 25 * DAY })
  const slack = createConnection('slack', { criadoEm: t0 - 20 * DAY })
  const notion = createConnection('notion', { criadoEm: t0 - 8 * DAY })
  createConnection('linear', {
    criadoEm: t0 - 2 * HOUR,
    estado: 'needs-login',
    erro: 'Sign in to your account to turn this connection on.',
    ferramentas: [],
  })
  for (const agentEntry of [seiva, teo, ana, rui, bia, max]) {
    agentEntry.acessos[`app:${slack.id}`] = 'escrever'
    agentEntry.acessos[`app:${notion.id}`] = agentEntry === rui ? 'ler' : 'escrever'
    if (agentEntry === teo || agentEntry === bia || agentEntry === seiva)
      agentEntry.acessos[`app:${github.id}`] = agentEntry === bia ? 'ler' : 'escrever'
  }

  const all: Participant[] = people.map((p) => ({ tipo: 'person', id: p.id }))
  const general = createConversation(
    'channel',
    'general',
    [...all, ...[seiva, rui].map((a) => ({ tipo: 'agent' as const, id: a.id }))],
    {
      id: 'cv-geral',
      descricao: 'Everyone on the team',
      criadoEm: t0 - 40 * DAY,
    },
  )
  const product = createConversation(
    'channel',
    'product',
    [...all, ...[seiva, teo, ana, bia].map((a) => ({ tipo: 'agent' as const, id: a.id }))],
    { id: 'cv-produto', descricao: 'Product and design decisions', criadoEm: t0 - 30 * DAY },
  )
  const release = createConversation(
    'channel',
    'launch',
    [...all, { tipo: 'agent', id: max.id }, { tipo: 'agent', id: ana.id }],
    {
      id: 'cv-lancamento',
      descricao: 'Beta launch plan',
      criadoEm: t0 - 8 * DAY,
    },
  )

  const m = (
    conversationId: string,
    author: DPerson | Agent,
    text: string,
    behind: number,
    extra: { partes?: Part[]; threadId?: string } = {},
  ) =>
    createMessage({
      conversaId: conversationId,
      autorTipo: 'workspaceId' in author ? 'agent' : 'person',
      autorId: author.id,
      texto: text,
      criadoEm: t0 - behind,
      partes: extra.partes ?? [],
      threadId: extra.threadId ?? null,
    })
  const steps = (behind: number, ...t: string[]): Part => ({
    tipo: 'steps',
    itens: t.map((x, i) => ({ texto: x, estado: 'feito', em: t0 - behind + i * 4000 })),
  })
  const [marina, caio] = [people[1] as DPerson, people[2] as DPerson]
  m(
    product.id,
    marina,
    '@Enrick can you decide the main button color by tomorrow? Teo needs it to close the PR.',
    3 * HOUR,
  )
  m(
    product.id,
    bia,
    '@Enrick I finished the iPhone test: the composer still disappears behind the keyboard when the conversation has a thread open. I left the steps in task #4.',
    50 * MIN,
  )
  m(
    product.id,
    max,
    'I prepared two versions of the beta announcement. Which one goes to the blog?',
    25 * MIN,
    {
      partes: [
        {
          tipo: 'choices',
          pergunta: 'Which version of the announcement goes to the blog?',
          opcoes: ['A, shorter', 'B, with the video', 'Neither yet'],
        },
      ],
    },
  )

  const history = (
    a: Agent,
    title: string,
    behind: number,
    state: Run['estado'] = 'ready',
    conversationId: string | null = null,
  ) => {
    const e = createRun({
      agenteId: a.id,
      pedido: title,
      titulo: title,
      conversaId: conversationId,
      criadoEm: t0 - behind,
    })
    Object.assign(e, {
      estado: state,
      tokensEntrada: 15_000 + Math.round(Math.random() * 90_000),
      tokensSaida: 2_000 + Math.round(Math.random() * 24_000),
      pessoaId:
        Math.random() < 0.7
          ? (a.responsavelId ?? eu.id)
          : (['p-enrick', 'p-marina', 'p-caio', 'p-julia'][Math.floor(Math.random() * 4)] ?? eu.id),
      atualizadoEm: t0 - behind + 40_000,
      passos: [{ texto: 'Done', estado: state === 'failed' ? 'failed' : 'done', em: t0 - behind }],
      ...(state === 'failed' ? { erro: 'Ollama did not respond in 60 s.' } : {}),
    })
    return e
  }
  const dayTasks = [
    ['Morning summary', 'Meeting minutes', 'Organize the calendar', 'Reply to Caio', 'Beta plan'],
    ['Review composer PR', 'Fix engine test', 'Run the build', 'Routines screen', 'Update dependencies'],
    ['Compare prices', 'Competitor radar', 'Read Orbita docs', 'Sources on approvals'],
    ["Close the day's costs", 'Check subscriptions'],
    ['Test tasks screen', 'Nightly mobile test', 'Check light theme'],
    ['Acme proposal', 'Beta contact list'],
  ]
  for (let d = 0; d < 7; d++) {
    for (const [i, a] of [seiva, teo, ana, rui, bia, max].entries()) {
      const times = [3, 4, 2, 1, 2, 1][i] ?? 1
      for (let k = 0; k < times; k++) {
        if (a === max && d < 2) continue
        history(
          a,
          dayTasks[i]?.[(d * 3 + k) % (dayTasks[i]?.length ?? 1)] ?? 'Request',
          d * DAY + (k + 1) * 2 * HOUR + i * 7 * MIN,
          a === rui && d === 3 ? 'failed' : 'ready',
        )
      }
    }
  }

  const caioSpent = personUsage('p-caio').gasto
  ws.ajustes.limites = {
    padrao: 40,
    porCargo: { 'ct-vendas': 25 },
    porPessoa: { 'p-caio': Math.max(0.5, Math.round((caioSpent / 0.86) * 100) / 100) },
    noLimite: 'parar',
    aviso80: true,
  }
  for (const [from, target, times] of [
    [seiva, teo, 2],
    [teo, bia, 3],
    [ana, seiva, 1],
    [max, rui, 1],
  ] as const)
    for (let i = 0; i < times; i++)
      register(
        'agente.chamou',
        `${from.nome} asked ${target.nome} for help`,
        { tipo: 'agent', id: from.id },
        { para: target.id },
      )

  m(
    general.id,
    eu,
    'Good morning, team! This is the week to close the beta. Priority is the approval flow and mobile.',
    2 * DAY + 3 * HOUR,
  )
  m(general.id, marina, 'Agreed. I will review the settings screens today.', 2 * DAY + 2.8 * HOUR)
  const costs = createDelivery(
    rui,
    'weekly-costs.md',
    'Weekly AI costs',
    '# Weekly AI costs\n\nRui · Friday\n\n| Agent | Runs | Cost |\n|---|---|---|\n| Teo | 28 | R$ 41.20 |\n| Seiva | 21 | R$ 18.90 |\n| Ana | 14 | R$ 33.10 |\n| Bia | 14 | R$ 6.40 |\n| Rui | 7 | R$ 0.00 (Ollama) |\n\nTotal: R$ 99.60, 12% below last week.\n\n## Where to save\n\n- Ana uses the larger model even for simple searches\n- Teo runs the full build on every test\n',
    null,
  )
  costs.criadoEm = t0 - 1 * DAY - 5 * HOUR
  const old: [Agent, string, string, string, number][] = [
    [
      ana,
      'research/competitors.md',
      'Competitor radar',
      '# Competitor radar\n\nOrbita, Nimbo and Coucou: prices, apps and what each one does best.\n',
      2,
    ],
    [
      ana,
      'research/prices.csv',
      'Competitor prices',
      'product,plan,price\nOrbita,Pro,20\nNimbo,Team,15\n',
      3,
    ],
    [
      teo,
      'notes/machine-architecture.md',
      'How machines connect',
      '# Machines\n\nThe machine connects to the server over WebSocket.\n',
      4,
    ],
    [teo, 'scripts/clear-cache.sh', 'Script to clear the cache', '#!/bin/sh\nrm -rf .cache\n', 5],
    [
      bia,
      'qa/mobile-script.md',
      'Mobile testing script',
      '# Script\n\n1. Open the conversation\n2. Send a message with the keyboard open\n',
      6,
    ],
    [
      seiva,
      'minutes/product-meeting.md',
      'Product meeting minutes',
      '# Minutes\n\nWe decided to close the beta on Friday.\n',
      7,
    ],
    [max, 'sales/acme-proposal.md', 'Proposal for Acme', '# Proposal\n\nTeam plan for 12 people.\n', 9],
    [
      rui,
      'finance/subscriptions.csv',
      "This month's subscriptions",
      'service,amount\nAnthropic,320\nOpenAI,85\n',
      11,
    ],
  ]
  for (const [a, path, title, content, days] of old) {
    const en = createDelivery(a, path, title, content, null)
    en.criadoEm = t0 - days * DAY - 3 * HOUR
  }
  deliveries.sort((x, y) => Number(y.fixada) - Number(x.fixada) || y.criadoEm - x.criadoEm)
  m(
    general.id,
    rui,
    'Weekly cost summary: **R$ 99.60**, 12% below last week. Ana is the one who spends the most per run.',
    DAY + 5 * HOUR,
    {
      partes: [
        steps(
          DAY + 5 * HOUR,
          'I read the usage from the last 7 days',
          'I calculated the cost per agent',
          'I wrote weekly-costs.md',
        ),
        {
          tipo: 'delivery',
          entregaId: costs.id,
          titulo: costs.titulo,
          formato: 'md',
          resumo: 'Total of R$ 99.60, with the cost per agent and where to save.',
        },
      ],
    },
  )
  const thread = m(
    general.id,
    caio,
    "@Seiva can you gather yesterday's meeting decisions into minutes?",
    5 * HOUR,
  )
  m(general.id, seiva, 'Sure. I wrote the minutes with the 4 decisions and the owners.', 5 * HOUR - 2 * MIN, {
    threadId: thread.id,
    partes: [
      steps(
        5 * HOUR,
        "I read yesterday's messages",
        'I separated decisions and owners',
        'I wrote meeting-minutes.md',
      ),
    ],
  })
  m(general.id, caio, 'Perfect, thanks!', 5 * HOUR - 6 * MIN, { threadId: thread.id })
  disk(seiva.id).set(
    'meeting-minutes.md',
    '# Meeting minutes\n\n## Decisions\n\n- Beta closes on Friday\n- Gold only for "needs you"\n- Mobile goes into the beta\n- Invitations come later\n',
  )
  m(
    general.id,
    marina,
    'I uploaded the new colors to Figma. Gold only for what needs you, as we agreed.',
    40 * MIN,
  )
  return { caio, geral: general, lancamento: release, m, marina, passos: steps, produto: product }
}
