import type { Agente, Delegacao, Proposta } from '@broto/tipos'
import { falasAntigasDoGeral } from '../conversaLonga'
import { criaEntrega, direta, disco } from '../criadores'
import { DIA, delegacoes, eu, HORA, MIN, memorias, novoId, type PessoaD, propostasDemo, ws } from '../estado'
import { aplicaDemo } from '../gestao'
import { documento } from '../planeja'
import type { semeiaConversas } from './conversas'
import type { semeiaTime } from './time'

export function semeiaProduto({
  ana,
  bia,
  caio,
  geral,
  lancamento,
  m,
  marina,
  max,
  passos,
  produto,
  rui,
  seiva,
  t0,
  teo,
}: ReturnType<typeof semeiaTime> & ReturnType<typeof semeiaConversas>) {
  m(produto.id, eu, '@Ana can you research how Nimbo, Orbita and Construct show approvals?', 3 * DIA)
  m(
    produto.id,
    ana,
    'I researched all three. Nimbo is the clearest: a card in the conversation with approve, decline and always approve. Orbita shows it only in the side panel, easy to miss.',
    3 * DIA - 6 * MIN,
    {
      partes: [
        passos(
          3 * DIA,
          'Opened Nimbo',
          'Opened orbita.dev',
          'Opened construct.computer',
          'Compared the flows',
        ),
      ],
    },
  )
  m(
    produto.id,
    marina,
    'Let\'s go with a card in the conversation + a "Needs you" block at the top of the list.',
    3 * DIA - 30 * MIN,
  )
  m(
    produto.id,
    bia,
    'I tested the composer on mobile: the send button disappears behind the keyboard on the iPhone. I opened task #3.',
    7 * HORA,
    {
      partes: [
        passos(
          7 * HORA,
          'Opened the app on the iPhone 15',
          'Reproduced the problem 3 times',
          'Created task #3',
        ),
      ],
    },
  )
  m(
    produto.id,
    teo,
    'Fixed it with `env(safe-area-inset-bottom)`. Small change, here is the before and after:',
    3 * HORA,
    {
      partes: [
        {
          tipo: 'mudanca',
          titulo: 'Composer respects the safe area',
          antes: 'padding-bottom: 12px',
          depois: 'padding-bottom: max(12px, env(safe-area-inset-bottom))',
          motivo: 'On the iPhone the keyboard covered the send button.',
        },
      ],
    },
  )

  const pede = (
    de: Agente,
    para: Agente,
    pedido: string,
    atras: number,
    fim: Partial<Delegacao>,
    conversaId: string | null,
  ) => {
    const d: Delegacao = {
      id: novoId('dl'),
      workspaceId: ws.id,
      deAgenteId: de.id,
      paraAgenteId: para.id,
      origemExecucaoId: novoId('ex'),
      chamadaId: novoId('ch'),
      execucaoId: null,
      conversaId,
      pedido,
      contexto: '',
      espera: true,
      estado: 'completed',
      resultado: '',
      erro: null,
      profundidade: 0,
      cadeia: [de.id],
      prazoEm: t0 - atras + 30 * MIN,
      criadoEm: t0 - atras,
      atualizadoEm: t0 - atras + 4 * MIN,
      ...fim,
    }
    delegacoes.push(d)
    return d
  }
  const d1 = pede(
    teo,
    bia,
    'Run the mobile test on build 0.9.3 and say whether the composer shows with the keyboard open',
    6 * HORA,
    {
      resultado:
        'Tested on the iPhone 15 and the Pixel 8: the composer stays visible with the keyboard. Nothing to fix.',
    },
    produto.id,
  )
  m(produto.id, teo, 'I asked Bia for the mobile test before releasing 0.9.3.', 6 * HORA, {
    partes: [{ tipo: 'delegacao', delegacaoId: d1.id }],
  })
  m(
    produto.id,
    bia,
    'Tested on the iPhone 15 and the Pixel 8: the composer stays visible with the keyboard.',
    6 * HORA - 4 * MIN,
  )
  m(produto.id, teo, 'Perfect, Bia confirmed. You can ship 0.9.3.', 6 * HORA - 5 * MIN)
  const d2 = pede(
    seiva,
    rui,
    "Add up the week's AI spend per agent and point out who went over the cap",
    25 * MIN,
    { estado: 'working', prazoEm: t0 + 20 * MIN, atualizadoEm: t0 - 2 * MIN },
    geral.id,
  )
  m(
    geral.id,
    seiva,
    "I asked Rui for the week's spend; I'll bring the summary as soon as he replies.",
    25 * MIN,
    {
      partes: [{ tipo: 'delegacao', delegacaoId: d2.id }],
    },
  )
  pede(
    max,
    ana,
    'Look up the prices of the three competitors for the Padaria Flor proposal',
    2 * DIA,
    { estado: 'expired', erro: 'no reply in 30 min', atualizadoEm: t0 - 2 * DIA + 30 * MIN },
    lancamento.id,
  )
  pede(
    seiva,
    teo,
    'Summarize what changed in the engine this week for the minutes',
    1 * DIA,
    {
      resultado:
        'Three changes: approvals resume from the same point, routines accept cron and deliveries become a card.',
    },
    geral.id,
  )
  pede(
    teo,
    ana,
    'See how competitors show the request for an ok',
    3 * DIA,
    {
      resultado: 'Nimbo shows the reason, Orbita only the command. I recommend showing the reason.',
      atualizadoEm: t0 - 3 * DIA + 9 * MIN,
    },
    produto.id,
  )
  delegacoes.sort((a, b) => b.criadoEm - a.criadoEm)

  m(lancamento.id, eu, 'Plan: closed beta with 20 teams in the first week.', 2 * DIA)
  m(
    lancamento.id,
    max,
    'I put together a list of 32 teams that asked for access. Want me to write the invitation?',
    2 * DIA - 20 * MIN,
  )

  const dLia = direta(seiva)
  dLia.criadoEm = t0 - 40 * DIA
  m(
    dLia.id,
    seiva,
    `Hi, Enrick! I am Seiva. I can write documents, organize tasks, schedule follow-ups and call other agents. Where do we start?`,
    40 * DIA,
  )
  m(dLia.id, eu, 'Put Max in automatic mode, he keeps asking for an ok on everything', 3 * HORA)
  {
    const mu = aplicaDemo(
      { tipo: 'alterar_agente', agenteId: max.id, dados: { autonomia: { modo: 'automatico' } } },
      { tipo: 'agente', id: seiva.id },
      null,
      'he asked for an ok on every email; the verifier blocks anything that strays from the request',
    )
    mu.criadoEm = t0 - 3 * HORA + MIN
    m(
      dLia.id,
      seiva,
      'Done: Max is now in automatic mode. If you do not like it, you can undo it right here.',
      3 * HORA - MIN,
      {
        partes: [
          passos(3 * HORA, 'Checked how Max is doing (ver_agente)', "Changed Max's autonomy"),
          {
            tipo: 'mudanca',
            titulo: "Max's autonomy",
            antes: 'inherits from the workspace (Balanced)',
            depois: 'Automatic',
            motivo: mu.motivo,
            mudancaId: mu.id,
          },
        ],
      },
    )
  }
  m(dLia.id, eu, 'Rui is spending a lot on simple reports. What can we do?', 50 * MIN)
  {
    const pr: Proposta = {
      id: novoId('pr'),
      workspaceId: ws.id,
      agenteId: seiva.id,
      execucaoId: null,
      conversaId: dLia.id,
      titulo: "Lower Rui's cost",
      porque:
        'Rui runs on the larger model for everything. Cost reports are repetitive: a smaller model and a weekly routine instead of one-off requests solve it.',
      itens: [
        {
          tipo: 'alterar_agente',
          agenteId: rui.id,
          dados: { modelo: 'claude-haiku-5-5', esforco: 'baixo', limiteMensal: 40 },
        },
        {
          tipo: 'criar_rotina',
          agenteId: rui.id,
          dados: {
            nome: 'Weekly costs',
            quando: '0 9 * * 1',
            instrucao: "Close the week's costs and post the summary in #general.",
          },
        },
      ],
      estado: 'open',
      decididaPor: null,
      decididaEm: null,
      erro: null,
      criadoEm: t0 - 48 * MIN,
    }
    propostasDemo.unshift(pr)
    m(
      dLia.id,
      seiva,
      'I put together a proposal with two changes. Nothing changes until you apply it.',
      48 * MIN,
      {
        partes: [
          passos(50 * MIN, "Checked Rui's spend for the month", 'Read his routines and model'),
          { tipo: 'proposta', propostaId: pr.id },
        ],
      },
    )
  }
  m(dLia.id, eu, 'Remind me tomorrow to review the contract with Caio', 26 * HORA)
  m(dLia.id, seiva, 'Agreed. I will be back tomorrow at 09:00.', 26 * HORA - MIN, {
    partes: [passos(26 * HORA, 'Scheduled a follow-up')],
  })
  const plano = criaEntrega(
    seiva,
    'weekly-plan.md',
    'Weekly plan',
    documento('Weekly plan', 'Organize the beta week', seiva),
    null,
  )
  plano.criadoEm = t0 - 3 * HORA
  plano.fixada = true
  m(dLia.id, eu, 'Organize the beta week into a plan', 3 * HORA + 2 * MIN)
  m(dLia.id, seiva, 'Done. The plan is below, with what has already changed and the next steps.', 3 * HORA, {
    partes: [
      passos(
        3 * HORA,
        'I read the open tasks',
        'I gathered the decisions from #product',
        'I wrote weekly-plan.md',
      ),
      {
        tipo: 'entrega',
        entregaId: plano.id,
        titulo: plano.titulo,
        formato: 'md',
        resumo: 'Three fronts for the week and what comes after the beta.',
      },
    ],
  })
  const memoBeta = memorias.find((x) => x.texto.startsWith('The beta closes'))
  m(
    dLia.id,
    eu,
    'Remember that the beta closes on Friday and the priority is approval and mobile',
    2 * DIA + 5 * MIN,
  )
  if (memoBeta)
    m(dLia.id, seiva, 'Noted. I will remember this in the next conversations.', 2 * DIA, {
      partes: [
        passos(2 * DIA, 'Save to memory'),
        { tipo: 'memoria', memoriaId: memoBeta.id, texto: memoBeta.texto },
      ],
    })
  m(dLia.id, eu, 'Summarize the open contracts for the Friday meeting', 14 * MIN)
  for (const atras of [13 * MIN, 9 * MIN])
    m(dLia.id, seiva, '', atras, {
      partes: [
        {
          tipo: 'erro',
          texto: 'The Claude Code login expired.',
          codigo: 'login_expirado',
          conta: 'Claude Code',
        },
      ],
    })
  dLia.lidaEm = t0 - 3 * HORA - MIN

  const dTeo = direta(teo)
  m(dTeo.id, eu, 'Teo, implement drag and drop on the task board and run the tests', 25 * MIN)
  disco(teo.id).set('broto-chat/README.md', '# broto.chat\n\nWhere your agents sprout.\n')
  disco(teo.id).set('broto-chat/package.json', '{\n  "name": "broto-chat",\n  "private": true\n}\n')
  disco(teo.id).set(
    'notes/drag-and-drop.md',
    '# Drag and drop\n\n- use the native drag API\n- column highlights on hover\n- keyboard: arrows move the card\n',
  )
  disco(teo.id).set(
    'notes/decisions.md',
    '# Technical decisions\n\n- Local SQLite first\n- SSE instead of WebSocket\n',
  )

  const dAna = direta(ana)
  m(dAna.id, eu, "Ana, pull Nimbo's current prices from their public API", 12 * MIN)
  disco(ana.id).set(
    'sources.md',
    '# Sources\n\n- nimbo.dev/precos\n- orbita.dev/docs\n- construct.computer\n',
  )

  const dRui = direta(rui)
  m(dRui.id, rui, 'I adjusted my costs routine to Friday at 5 pm, as you asked.', 2 * DIA, {
    partes: [
      {
        tipo: 'mudanca',
        titulo: 'Routine "Weekly costs"',
        antes: 'every Monday at 09:00',
        depois: 'every Friday at 17:00',
        motivo: 'Requested by Enrick in #general.',
      },
    ],
  })
  m(dRui.id, rui, '', 4 * DIA, {
    partes: [{ tipo: 'erro', texto: 'Ollama did not respond in 60 s. Is it running on localhost:11434?' }],
  })
  dRui.lidaEm = t0

  const dBia = direta(bia)
  m(dBia.id, bia, 'I finished the round of mobile tests: 2 problems, both became tasks.', 6 * HORA)
  dBia.lidaEm = t0 - 7 * HORA

  const dMax = direta(max)
  m(dMax.id, max, 'Hi! I am Max, from sales. I prepare proposals and follow up on contacts.', 6 * DIA)
  dMax.lidaEm = t0

  for (const f of falasAntigasDoGeral<PessoaD | Agente>([marina, caio, seiva, rui, eu], DIA, HORA))
    m(geral.id, f.autor, f.texto, f.atras)

  for (const c of [geral, produto, lancamento]) c.lidaEm = t0 - 6 * HORA
  geral.lidaEm = t0 - 4 * HORA
  return { dAna, dBia, dLia, dMax, dTeo, plano }
}
