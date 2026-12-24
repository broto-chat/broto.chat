import type { Agente, Execucao, Parte, Participante } from '@broto/tipos'
import {
  criaConexao,
  criaConversa,
  criaEntrega,
  criaExecucao,
  criaMensagem,
  disco,
  registra,
} from '../criadores'
import { DIA, entregas, eu, HORA, MIN, type PessoaD, pessoas, ws } from '../estado'
import { usoDaPessoa } from '../servidor'
import type { semeiaTime } from './time'

export function semeiaConversas({ ana, bia, max, rui, seiva, t0, teo }: ReturnType<typeof semeiaTime>) {
  const github = criaConexao('github', { id: 'cx-github', criadoEm: t0 - 25 * DIA })
  const slack = criaConexao('slack', { criadoEm: t0 - 20 * DIA })
  const notion = criaConexao('notion', { criadoEm: t0 - 8 * DIA })
  criaConexao('linear', {
    criadoEm: t0 - 2 * HORA,
    estado: 'needs-login',
    erro: 'Sign in to your account to turn this connection on.',
    ferramentas: [],
  })
  for (const ag of [seiva, teo, ana, rui, bia, max]) {
    ag.acessos[`app:${slack.id}`] = 'escrever'
    ag.acessos[`app:${notion.id}`] = ag === rui ? 'ler' : 'escrever'
    if (ag === teo || ag === bia || ag === seiva)
      ag.acessos[`app:${github.id}`] = ag === bia ? 'ler' : 'escrever'
  }

  const todos: Participante[] = pessoas.map((p) => ({ tipo: 'pessoa', id: p.id }))
  const geral = criaConversa(
    'canal',
    'general',
    [...todos, ...[seiva, rui].map((a) => ({ tipo: 'agente' as const, id: a.id }))],
    {
      id: 'cv-geral',
      descricao: 'Everyone on the team',
      criadoEm: t0 - 40 * DIA,
    },
  )
  const produto = criaConversa(
    'canal',
    'product',
    [...todos, ...[seiva, teo, ana, bia].map((a) => ({ tipo: 'agente' as const, id: a.id }))],
    { id: 'cv-produto', descricao: 'Product and design decisions', criadoEm: t0 - 30 * DIA },
  )
  const lancamento = criaConversa(
    'canal',
    'launch',
    [...todos, { tipo: 'agente', id: max.id }, { tipo: 'agente', id: ana.id }],
    {
      id: 'cv-lancamento',
      descricao: 'Beta launch plan',
      criadoEm: t0 - 8 * DIA,
    },
  )

  const m = (
    conversaId: string,
    autor: PessoaD | Agente,
    texto: string,
    atras: number,
    extra: { partes?: Parte[]; threadId?: string } = {},
  ) =>
    criaMensagem({
      conversaId,
      autorTipo: 'workspaceId' in autor ? 'agente' : 'pessoa',
      autorId: autor.id,
      texto,
      criadoEm: t0 - atras,
      partes: extra.partes ?? [],
      threadId: extra.threadId ?? null,
    })
  const passos = (atras: number, ...t: string[]): Parte => ({
    tipo: 'passos',
    itens: t.map((x, i) => ({ texto: x, estado: 'feito', em: t0 - atras + i * 4000 })),
  })
  const [marina, caio] = [pessoas[1] as PessoaD, pessoas[2] as PessoaD]
  m(
    produto.id,
    marina,
    '@Enrick can you decide the main button color by tomorrow? Teo needs it to close the PR.',
    3 * HORA,
  )
  m(
    produto.id,
    bia,
    '@Enrick I finished the iPhone test: the composer still disappears behind the keyboard when the conversation has a thread open. I left the steps in task #4.',
    50 * MIN,
  )
  m(
    produto.id,
    max,
    'I prepared two versions of the beta announcement. Which one goes to the blog?',
    25 * MIN,
    {
      partes: [
        {
          tipo: 'escolhas',
          pergunta: 'Which version of the announcement goes to the blog?',
          opcoes: ['A, shorter', 'B, with the video', 'Neither yet'],
        },
      ],
    },
  )

  const historico = (
    a: Agente,
    titulo: string,
    atras: number,
    estado: Execucao['estado'] = 'ready',
    conversaId: string | null = null,
  ) => {
    const e = criaExecucao({ agenteId: a.id, pedido: titulo, titulo, conversaId, criadoEm: t0 - atras })
    Object.assign(e, {
      estado,
      tokensEntrada: 15_000 + Math.round(Math.random() * 90_000),
      tokensSaida: 2_000 + Math.round(Math.random() * 24_000),
      pessoaId:
        Math.random() < 0.7
          ? (a.responsavelId ?? eu.id)
          : (['p-enrick', 'p-marina', 'p-caio', 'p-julia'][Math.floor(Math.random() * 4)] ?? eu.id),
      atualizadoEm: t0 - atras + 40_000,
      passos: [{ texto: 'Done', estado: estado === 'failed' ? 'failed' : 'done', em: t0 - atras }],
      ...(estado === 'failed' ? { erro: 'Ollama did not respond in 60 s.' } : {}),
    })
    return e
  }
  for (const [a, titulo, atras] of [
    [seiva, 'Friday meeting summary', 13 * MIN],
    [seiva, 'Friday meeting summary', 9 * MIN],
    [rui, 'Weekly cost report', 21 * MIN],
  ] as const)
    Object.assign(historico(a, titulo, atras, 'failed'), {
      erro: 'claude exited with code 1: OAuth token has expired. Please run /login',
      erroConta: { codigo: 'login_expirado', conta: 'Claude Code' },
    })
  const tarefasDia = [
    ['Morning summary', 'Meeting minutes', 'Organize the calendar', 'Reply to Caio', 'Beta plan'],
    ['Review composer PR', 'Fix engine test', 'Run the build', 'Routines screen', 'Update dependencies'],
    ['Compare prices', 'Competitor radar', 'Read Orbita docs', 'Sources on approvals'],
    ["Close the day's costs", 'Check subscriptions'],
    ['Test tasks screen', 'Nightly mobile test', 'Check light theme'],
    ['Acme proposal', 'Beta contact list'],
  ]
  for (let d = 0; d < 7; d++) {
    for (const [i, a] of [seiva, teo, ana, rui, bia, max].entries()) {
      const vezes = [3, 4, 2, 1, 2, 1][i] ?? 1
      for (let k = 0; k < vezes; k++) {
        if (a === max && d < 2) continue
        historico(
          a,
          tarefasDia[i]?.[(d * 3 + k) % (tarefasDia[i]?.length ?? 1)] ?? 'Request',
          d * DIA + (k + 1) * 2 * HORA + i * 7 * MIN,
          a === rui && d === 3 ? 'failed' : 'ready',
        )
      }
    }
  }

  const gastoCaio = usoDaPessoa('p-caio').gasto
  ws.ajustes.limites = {
    padrao: 40,
    porCargo: { 'ct-vendas': 25 },
    porPessoa: { 'p-caio': Math.max(0.5, Math.round((gastoCaio / 0.86) * 100) / 100) },
    noLimite: 'parar',
    aviso80: true,
  }
  for (const [de, para, vezes] of [
    [seiva, teo, 2],
    [teo, bia, 3],
    [ana, seiva, 1],
    [max, rui, 1],
  ] as const)
    for (let i = 0; i < vezes; i++)
      registra(
        'agente.chamou',
        `${de.nome} asked ${para.nome} for help`,
        { tipo: 'agente', id: de.id },
        { para: para.id },
      )

  m(
    geral.id,
    eu,
    'Good morning, team! This is the week to close the beta. Priority is the approval flow and mobile.',
    2 * DIA + 3 * HORA,
  )
  m(geral.id, marina, 'Agreed. I will review the settings screens today.', 2 * DIA + 2.8 * HORA)
  const custos = criaEntrega(
    rui,
    'weekly-costs.md',
    'Weekly AI costs',
    '# Weekly AI costs\n\nRui · Friday\n\n| Agent | Runs | Cost |\n|---|---|---|\n| Teo | 28 | R$ 41.20 |\n| Seiva | 21 | R$ 18.90 |\n| Ana | 14 | R$ 33.10 |\n| Bia | 14 | R$ 6.40 |\n| Rui | 7 | R$ 0.00 (Ollama) |\n\nTotal: R$ 99.60, 12% below last week.\n\n## Where to save\n\n- Ana uses the larger model even for simple searches\n- Teo runs the full build on every test\n',
    null,
  )
  custos.criadoEm = t0 - 1 * DIA - 5 * HORA
  const antigas: [Agente, string, string, string, number][] = [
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
  for (const [a, caminho, titulo, conteudo, dias] of antigas) {
    const en = criaEntrega(a, caminho, titulo, conteudo, null)
    en.criadoEm = t0 - dias * DIA - 3 * HORA
  }
  entregas.sort((x, y) => Number(y.fixada) - Number(x.fixada) || y.criadoEm - x.criadoEm)
  m(
    geral.id,
    rui,
    'Weekly cost summary: **R$ 99.60**, 12% below last week. Ana is the one who spends the most per run.',
    DIA + 5 * HORA,
    {
      partes: [
        passos(
          DIA + 5 * HORA,
          'I read the usage from the last 7 days',
          'I calculated the cost per agent',
          'I wrote weekly-costs.md',
        ),
        {
          tipo: 'entrega',
          entregaId: custos.id,
          titulo: custos.titulo,
          formato: 'md',
          resumo: 'Total of R$ 99.60, with the cost per agent and where to save.',
        },
      ],
    },
  )
  const fio = m(geral.id, caio, "@Seiva can you gather yesterday's meeting decisions into minutes?", 5 * HORA)
  m(geral.id, seiva, 'Sure. I wrote the minutes with the 4 decisions and the owners.', 5 * HORA - 2 * MIN, {
    threadId: fio.id,
    partes: [
      passos(
        5 * HORA,
        "I read yesterday's messages",
        'I separated decisions and owners',
        'I wrote meeting-minutes.md',
      ),
    ],
  })
  m(geral.id, caio, 'Perfect, thanks!', 5 * HORA - 6 * MIN, { threadId: fio.id })
  disco(seiva.id).set(
    'meeting-minutes.md',
    '# Meeting minutes\n\n## Decisions\n\n- Beta closes on Friday\n- Gold only for "needs you"\n- Mobile goes into the beta\n- Invitations come later\n',
  )
  m(
    geral.id,
    marina,
    'I uploaded the new colors to Figma. Gold only for what needs you, as we agreed.',
    40 * MIN,
  )
  return { caio, geral, lancamento, m, marina, passos, produto }
}
