import type { Agente, Aprovacao, Tarefa } from '@broto/tipos'
import { criaEntrega, criaExecucao, criaRotina, criaTarefa, defineEstado } from '../criadores'
import {
  aprovacoes,
  continuacoes,
  DIA,
  espera,
  eu,
  eventos,
  filas,
  HORA,
  MIN,
  novoId,
  type PessoaD,
  tarefas,
  ws,
} from '../estado'
import { anda, salva, termina } from '../execucao'
import type { semeiaConversas } from './conversas'
import type { semeiaProduto } from './produto'
import type { semeiaTime } from './time'

export function semeiaTrabalho({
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
}: ReturnType<typeof semeiaTime> & ReturnType<typeof semeiaConversas> & ReturnType<typeof semeiaProduto>) {
  const tf = (titulo: string, estado: Tarefa['estado'], a: Agente | null, atras: number, descricao = '') => {
    const t = criaTarefa({
      titulo,
      estado,
      agenteId: a?.id ?? null,
      descricao,
      criadoEm: t0 - atras,
      atualizadoEm: t0 - atras / 2,
    })
    return t
  }
  tf(
    'Write the beta invitation',
    'a_fazer',
    max,
    2 * DIA,
    'Direct tone, 3 paragraphs, with the sign-up link.',
  )
  Object.assign(tarefas[tarefas.length - 1] as Tarefa, {
    prazo: new Date(t0 + 2 * DIA).setHours(0, 0, 0, 0),
    prioridade: 'alta',
    comentarios: [
      {
        id: 'cm1',
        autorTipo: 'pessoa',
        autorId: 'p-marina',
        texto: 'Use the tone from the sign-up page.',
        em: t0 - DIA,
      },
    ],
  })
  tf('Review the empty-screen texts', 'a_fazer', null, DIA)
  tf(
    'Send button disappears behind the keyboard on the iPhone',
    'feita',
    teo,
    7 * HORA,
    'Steps: open a conversation on the iPhone 15, tap the composer, the button disappears.',
  )
  const quadro = tf(
    'Drag and drop on the task board',
    'fazendo',
    teo,
    30 * MIN,
    'With keyboard too. Run the tests before sending.',
  )
  Object.assign(quadro, {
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
  tf('Compare competitor prices', 'fazendo', ana, 15 * MIN)
  tf('October cost report', 'revisao', rui, 3 * DIA)
  tf('Test the routines screen on mobile', 'a_fazer', bia, 5 * HORA)
  tf('Product meeting minutes', 'feita', seiva, 5 * HORA)
  const planoBeta = tf('Beta week plan', 'revisao', seiva, 3 * HORA)
  Object.assign(planoBeta, {
    provas: [
      {
        id: 'pv-1',
        tipo: 'estados',
        titulo: "How the plan progresses, from the user's point of view",
        texto:
          'Draft -> In review: Seiva delivers\nIn review -> Approved: you approve\nIn review -> Draft: you ask for changes',
        em: t0 - 2 * HORA,
      },
      {
        id: 'pv-2',
        tipo: 'saida',
        titulo: 'The project contract passed',
        texto: 'beta-plan · 4c1e9a2\n12 rules up to date\npassed  lint\npassed  tests',
        em: t0 - 2 * HORA,
      },
    ],
  })

  const rt = (
    a: Agente,
    nome: string,
    quando: string,
    instrucao: string,
    conversaId: string | null,
    ultima?: number,
  ) => {
    const r = criaRotina({ agenteId: a.id, nome, quando, instrucao, conversaId, criadoEm: t0 - 20 * DIA })
    if (ultima) Object.assign(r, { ultimaEm: t0 - ultima, ultimoEstado: 'pronta' })
    return r
  }
  rt(
    seiva,
    'Morning summary',
    '30 8 * * 1-5',
    'Summarize what moved since yesterday and what needs me today.',
    dLia.id,
    11 * HORA,
  )
  rt(
    rui,
    'Weekly costs',
    '0 17 * * 5',
    'Add up the AI cost per agent and post it in #general.',
    geral.id,
    DIA + 5 * HORA,
  )
  rt(
    bia,
    'Nightly mobile test',
    '0 22 * * *',
    'Open the main screens on mobile and record what broke.',
    dBia.id,
    20 * HORA,
  )
  rt(ana, 'Competitor radar', '0 10 * * 1', 'Check news from Nimbo, Orbita and Construct.', produto.id)
  const desligada = rt(
    max,
    'Contact follow-up',
    '0 14 * * 2,4',
    'Remind me of contacts with no reply for 3 days.',
    dMax.id,
  )
  desligada.ativa = false
  desligada.proximaEm = null
  criaRotina({
    agenteId: max.id,
    nome: 'New contact on the website',
    quando: 'webhook',
    gatilho: 'webhook',
    token: 'k3J9qPz2vX8mR4tL6wYc1nB5',
    proximaEm: null,
    instrucao: 'Read the contact that came in from the website form and prepare a reply.',
    conversaId: lancamento.id,
    ultimaEm: t0 - 5 * HORA,
    ultimoEstado: 'pronta',
  })
  criaRotina({
    agenteId: seiva.id,
    nome: 'Follow-up: check whether Caio replied about the contract',
    quando: 'uma vez',
    instrucao: 'Check whether Caio replied about the contract',
    conversaId: dLia.id,
    proximaEm: t0 + 3 * MIN,
  })

  const eTeo = criaExecucao({
    agenteId: teo.id,
    pedido: 'Implement drag and drop on the task board and run the tests',
    titulo: 'Drag and drop on the board',
    conversaId: dTeo.id,
    tarefaId: quadro.id,
    criadoEm: t0 - 24 * MIN,
  })
  eTeo.estado = 'rodando'
  eTeo.passos = [
    { texto: 'I read Trabalho.tsx and the board style', estado: 'feito', em: t0 - 23 * MIN },
    { texto: 'I wrote the drag with the native API', estado: 'feito', em: t0 - 15 * MIN },
    { texto: 'Added the keyboard: arrows move the card', estado: 'rodando', em: t0 - 4 * MIN },
  ]
  teo.estado = 'trabalhando'
  teo.atividade = 'Added the keyboard: arrows move the card'
  teo.estadoDesde = t0 - 24 * MIN

  const eAna = criaExecucao({
    agenteId: ana.id,
    pedido: "Pull Nimbo's current prices from their public API",
    titulo: 'Nimbo prices',
    conversaId: dAna.id,
    criadoEm: t0 - 11 * MIN,
  })
  eAna.estado = 'esperando'
  eAna.passos = [
    { texto: 'I found the API documentation', estado: 'feito', em: t0 - 11 * MIN },
    { texto: 'Call api.nimbo.dev/v1/planos', estado: 'esperando', em: t0 - 10 * MIN },
  ]
  const apAna: Aprovacao = {
    id: novoId('ap'),
    workspaceId: ws.id,
    execucaoId: eAna.id,
    agenteId: ana.id,
    conversaId: dAna.id,
    ferramenta: 'chamar_api',
    argumentos: { url: 'https://api.nimbo.dev/v1/planos', metodo: 'GET' },
    titulo: 'Call api.nimbo.dev/v1/planos',
    resumo: 'GET https://api.nimbo.dev/v1/planos\nno body, no credentials',
    risco: 'medio',
    motivo: "Ana's careful mode (changes something)",
    liberavel: true,
    estado: 'pendente',
    decididaPor: null,
    decididaEm: null,
    criadoEm: t0 - 10 * MIN,
  }
  aprovacoes.push(apAna)
  m(
    dAna.id,
    ana,
    'I found the public API. I am going to call an outside address, so I need your ok.',
    10 * MIN,
    {
      partes: [{ tipo: 'aprovacao', aprovacaoId: apAna.id }],
    },
  ).execucaoId = eAna.id
  ana.estado = 'esperando'
  ana.atividade = apAna.titulo
  ana.estadoDesde = t0 - 10 * MIN

  const ev = (tipo: string, resumo: string, atras: number, ator: PessoaD | Agente) =>
    eventos.push({
      id: novoId('ev'),
      workspaceId: ws.id,
      tipo,
      atorTipo: 'workspaceId' in ator ? 'agente' : 'pessoa',
      atorId: ator.id,
      iniciador: 'workspaceId' in ator ? 'nao_registrado' : 'pessoa',
      iniciadorId: 'workspaceId' in ator ? null : ator.id,
      resumo,
      dados: {},
      criadoEm: t0 - atras,
    })
  ev('aprovacao.pedida', 'Asked: Call api.nimbo.dev/v1/planos', 10 * MIN, ana)
  ev('tarefa.movida', 'Moved #4 to Doing', 24 * MIN, teo)
  ev('agente.alterado', "Changed Teo's access", 2 * HORA, eu)
  ev('aprovacao.aprovada', 'Approved: Run bun test', 7 * HORA, marina)
  ev('entrega.criada', 'Delivered Weekly AI costs', DIA + 5 * HORA, rui)
  ev('rotina.alterada', 'Changed the schedule of Weekly costs', 2 * DIA, rui)
  ev('aprovacao.recusada', 'Declined: Delete dist/ folder', 3 * DIA, eu)
  ev('agente.criado', 'Created the agent Max', 6 * DIA, eu)
  ev('agente.criado', 'Created the agent Bia', 10 * DIA, marina)
  ev('pessoa.entrou', 'Caio Lima joined the workspace', 12 * DIA, caio)
  ev('segredo.salvo', 'Saved ANTHROPIC_API_KEY', 39 * DIA, eu)
  ev('workspace.criado', 'Created the workspace Broto Team', 40 * DIA, eu)
  eventos.sort((a, b) => b.criadoEm - a.criadoEm)

  setTimeout(async () => {
    const ok = await anda(eTeo, teo, ['I ran the board tests', 'I checked on mobile'])
    if (!ok) return
    const conteudo =
      '# Drag and drop\n\nTeo · today\n\n- Cards drag between columns with the native API\n- Arrows move the card with the keyboard\n- The column highlights on hover\n\nTests: 36 passed, 0 failed.\n'
    const en = criaEntrega(teo, 'notes/delivery-drag.md', 'Drag and drop on the board', conteudo, eTeo.id)
    termina(
      eTeo,
      teo,
      'Done: the board accepts drag and drop, with keyboard too. All 36 tests passed. I left the task in review.',
      [
        {
          tipo: 'entrega',
          entregaId: en.id,
          titulo: en.titulo,
          formato: 'md',
          resumo: 'What changed on the board and the test results.',
        },
      ],
    )
  }, 9000)
  filas.set(teo.id, espera(16_000))
  filas.set(
    ana.id,
    new Promise<void>((fim) => {
      continuacoes.set(eAna.id, async () => {
        continuacoes.delete(eAna.id)
        const aprovada = apAna.estado === 'aprovada'
        salva(eAna, {
          estado: 'rodando',
          passos: eAna.passos.map((p) =>
            p.estado === 'esperando' ? { ...p, estado: aprovada ? 'feito' : 'falhou' } : p,
          ),
        })
        defineEstado(ana, 'trabalhando', aprovada ? 'Reading the API response' : 'Looking for another way')
        await espera(1600)
        termina(
          eAna,
          ana,
          aprovada
            ? "The API responded. Nimbo's current plans:\n\n- **Free**: 1 agent, 100 runs/month\n- **Team**: R$ 49 per person, unlimited agents\n- **Business**: on request, with SSO\n\nWant me to compare with our plan in the pricing document?"
            : 'All good, I did not call the API. I can read the public pricing page instead, if you prefer.',
          [],
        )
        fim()
      })
    }),
  )
}
