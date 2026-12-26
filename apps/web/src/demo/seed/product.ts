import type { Agent, Delegation, Proposal } from '@broto/types'
import { createDelivery, direct, disk } from '../criadores'
import { generalOldUtterances } from '../longConversation'
import { applyDemo } from '../management'
import { documento } from '../plan'
import { DAY, type DPerson, delegations, demoProposals, eu, HOUR, MIN, memories, newId, ws } from '../state'
import type { seedConversations } from './conversations'
import type { seedTeam } from './teamPackage'

export function seedProduct({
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
}: ReturnType<typeof seedTeam> & ReturnType<typeof seedConversations>) {
  m(produto.id, eu, '@Ana can you research how Nimbo, Orbita and Construct show approvals?', 3 * DAY)
  m(
    produto.id,
    ana,
    'I researched all three. Nimbo is the clearest: a card in the conversation with approve, decline and always approve. Orbita shows it only in the side panel, easy to miss.',
    3 * DAY - 6 * MIN,
    {
      partes: [
        passos(
          3 * DAY,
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
    3 * DAY - 30 * MIN,
  )
  m(
    produto.id,
    bia,
    'I tested the composer on mobile: the send button disappears behind the keyboard on the iPhone. I opened task #3.',
    7 * HOUR,
    {
      partes: [
        passos(
          7 * HOUR,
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
    3 * HOUR,
    {
      partes: [
        {
          tipo: 'change',
          titulo: 'Composer respects the safe area',
          antes: 'padding-bottom: 12px',
          depois: 'padding-bottom: max(12px, env(safe-area-inset-bottom))',
          motivo: 'On the iPhone the keyboard covered the send button.',
        },
      ],
    },
  )

  const request = (
    from: Agent,
    target: Agent,
    pedido: string,
    behind: number,
    end: Partial<Delegation>,
    conversationId: string | null,
  ) => {
    const d: Delegation = {
      id: newId('dl'),
      workspaceId: ws.id,
      deAgenteId: from.id,
      paraAgenteId: target.id,
      origemExecucaoId: newId('ex'),
      chamadaId: newId('ch'),
      execucaoId: null,
      conversaId: conversationId,
      pedido,
      contexto: '',
      espera: true,
      estado: 'completed',
      resultado: '',
      erro: null,
      profundidade: 0,
      cadeia: [from.id],
      prazoEm: t0 - behind + 30 * MIN,
      criadoEm: t0 - behind,
      atualizadoEm: t0 - behind + 4 * MIN,
      ...end,
    }
    delegations.push(d)
    return d
  }
  const d1 = request(
    teo,
    bia,
    'Run the mobile test on build 0.9.3 and say whether the composer shows with the keyboard open',
    6 * HOUR,
    {
      resultado:
        'Tested on the iPhone 15 and the Pixel 8: the composer stays visible with the keyboard. Nothing to fix.',
    },
    produto.id,
  )
  m(produto.id, teo, 'I asked Bia for the mobile test before releasing 0.9.3.', 6 * HOUR, {
    partes: [{ tipo: 'delegation', delegacaoId: d1.id }],
  })
  m(
    produto.id,
    bia,
    'Tested on the iPhone 15 and the Pixel 8: the composer stays visible with the keyboard.',
    6 * HOUR - 4 * MIN,
  )
  m(produto.id, teo, 'Perfect, Bia confirmed. You can ship 0.9.3.', 6 * HOUR - 5 * MIN)
  const d2 = request(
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
      partes: [{ tipo: 'delegation', delegacaoId: d2.id }],
    },
  )
  request(
    max,
    ana,
    'Look up the prices of the three competitors for the Padaria Flor proposal',
    2 * DAY,
    { estado: 'expired', erro: 'no reply in 30 min', atualizadoEm: t0 - 2 * DAY + 30 * MIN },
    lancamento.id,
  )
  request(
    seiva,
    teo,
    'Summarize what changed in the engine this week for the minutes',
    1 * DAY,
    {
      resultado:
        'Three changes: approvals resume from the same point, routines accept cron and deliveries become a card.',
    },
    geral.id,
  )
  request(
    teo,
    ana,
    'See how competitors show the request for an ok',
    3 * DAY,
    {
      resultado: 'Nimbo shows the reason, Orbita only the command. I recommend showing the reason.',
      atualizadoEm: t0 - 3 * DAY + 9 * MIN,
    },
    produto.id,
  )
  delegations.sort((a, b) => b.criadoEm - a.criadoEm)

  m(lancamento.id, eu, 'Plan: closed beta with 20 teams in the first week.', 2 * DAY)
  m(
    lancamento.id,
    max,
    'I put together a list of 32 teams that asked for access. Want me to write the invitation?',
    2 * DAY - 20 * MIN,
  )

  const dLia = direct(seiva)
  dLia.criadoEm = t0 - 40 * DAY
  m(
    dLia.id,
    seiva,
    `Hi, Enrick! I am Seiva. I can write documents, organize tasks, schedule follow-ups and call other agents. Where do we start?`,
    40 * DAY,
  )
  m(dLia.id, eu, 'Put Max in automatic mode, he keeps asking for an ok on everything', 3 * HOUR)
  {
    const mu = applyDemo(
      { tipo: 'alterar_agente', agenteId: max.id, dados: { autonomia: { modo: 'automatico' } } },
      { tipo: 'agent', id: seiva.id },
      null,
      'he asked for an ok on every email; the verifier blocks anything that strays from the request',
    )
    mu.criadoEm = t0 - 3 * HOUR + MIN
    m(
      dLia.id,
      seiva,
      'Done: Max is now in automatic mode. If you do not like it, you can undo it right here.',
      3 * HOUR - MIN,
      {
        partes: [
          passos(3 * HOUR, 'Checked how Max is doing (view_agent)', "Changed Max's autonomy"),
          {
            tipo: 'change',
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
    const pr: Proposal = {
      id: newId('pr'),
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
          dados: { modelo: 'claude-haiku-5-5', esforco: 'low', limiteMensal: 40 },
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
    demoProposals.unshift(pr)
    m(
      dLia.id,
      seiva,
      'I put together a proposal with two changes. Nothing changes until you apply it.',
      48 * MIN,
      {
        partes: [
          passos(50 * MIN, "Checked Rui's spend for the month", 'Read his routines and model'),
          { tipo: 'proposal', propostaId: pr.id },
        ],
      },
    )
  }
  m(dLia.id, eu, 'Remind me tomorrow to review the contract with Caio', 26 * HOUR)
  m(dLia.id, seiva, 'Agreed. I will be back tomorrow at 09:00.', 26 * HOUR - MIN, {
    partes: [passos(26 * HOUR, 'Scheduled a follow-up')],
  })
  const plan = createDelivery(
    seiva,
    'weekly-plan.md',
    'Weekly plan',
    documento('Weekly plan', 'Organize the beta week', seiva),
    null,
  )
  plan.criadoEm = t0 - 3 * HOUR
  plan.fixada = true
  m(dLia.id, eu, 'Organize the beta week into a plan', 3 * HOUR + 2 * MIN)
  m(dLia.id, seiva, 'Done. The plan is below, with what has already changed and the next steps.', 3 * HOUR, {
    partes: [
      passos(
        3 * HOUR,
        'I read the open tasks',
        'I gathered the decisions from #product',
        'I wrote weekly-plan.md',
      ),
      {
        tipo: 'delivery',
        entregaId: plan.id,
        titulo: plan.titulo,
        formato: 'md',
        resumo: 'Three fronts for the week and what comes after the beta.',
      },
    ],
  })
  const memoBeta = memories.find((x) => x.texto.startsWith('The beta closes'))
  m(
    dLia.id,
    eu,
    'Remember that the beta closes on Friday and the priority is approval and mobile',
    2 * DAY + 5 * MIN,
  )
  if (memoBeta)
    m(dLia.id, seiva, 'Noted. I will remember this in the next conversations.', 2 * DAY, {
      partes: [
        passos(2 * DAY, 'Save to memory'),
        { tipo: 'memory', memoriaId: memoBeta.id, texto: memoBeta.texto },
      ],
    })
  dLia.lidaEm = t0 - 3 * HOUR - MIN

  const dTeo = direct(teo)
  m(dTeo.id, eu, 'Teo, implement drag and drop on the task board and run the tests', 25 * MIN)
  disk(teo.id).set('broto-chat/README.md', '# broto.chat\n\nWhere your agents sprout.\n')
  disk(teo.id).set('broto-chat/package.json', '{\n  "name": "broto-chat",\n  "private": true\n}\n')
  disk(teo.id).set(
    'notes/drag-and-drop.md',
    '# Drag and drop\n\n- use the native drag API\n- column highlights on hover\n- keyboard: arrows move the card\n',
  )
  disk(teo.id).set(
    'notes/decisions.md',
    '# Technical decisions\n\n- Local SQLite first\n- SSE instead of WebSocket\n',
  )

  const dAna = direct(ana)
  m(dAna.id, eu, "Ana, pull Nimbo's current prices from their public API", 12 * MIN)
  disk(ana.id).set('sources.md', '# Sources\n\n- nimbo.dev/precos\n- orbita.dev/docs\n- construct.computer\n')

  const dRui = direct(rui)
  m(dRui.id, rui, 'I adjusted my costs routine to Friday at 5 pm, as you asked.', 2 * DAY, {
    partes: [
      {
        tipo: 'change',
        titulo: 'Routine "Weekly costs"',
        antes: 'every Monday at 09:00',
        depois: 'every Friday at 17:00',
        motivo: 'Requested by Enrick in #general.',
      },
    ],
  })
  m(dRui.id, rui, '', 4 * DAY, {
    partes: [{ tipo: 'error', texto: 'Ollama did not respond in 60 s. Is it running on localhost:11434?' }],
  })
  dRui.lidaEm = t0

  const dBia = direct(bia)
  m(dBia.id, bia, 'I finished the round of mobile tests: 2 problems, both became tasks.', 6 * HOUR)
  dBia.lidaEm = t0 - 7 * HOUR

  const dMax = direct(max)
  m(dMax.id, max, 'Hi! I am Max, from sales. I prepare proposals and follow up on contacts.', 6 * DAY)
  dMax.lidaEm = t0

  for (const f of generalOldUtterances<DPerson | Agent>([marina, caio, seiva, rui, eu], DAY, HOUR))
    m(geral.id, f.autor, f.texto, f.atras)

  for (const c of [geral, produto, lancamento]) c.lidaEm = t0 - 6 * HOUR
  geral.lidaEm = t0 - 4 * HOUR
  return { dAna, dBia, dLia, dMax, dTeo, plano: plan }
}
