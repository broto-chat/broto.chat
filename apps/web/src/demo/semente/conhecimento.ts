import { aplicaModelo, HABILIDADES_PRONTAS, REGRAS_CEREBRO_PADRAO } from '@broto/tipos'
import { criaHabilidade, criaMemoria, criaPagina } from '../criadores'
import { DIA, eu, HORA, MIN, ws } from '../estado'
import type { semeiaTime } from './time'

export function semeiaConhecimento({
  ana,
  bia,
  operacoes,
  rui,
  seiva,
  setorProduto,
  t0,
  teo,
}: ReturnType<typeof semeiaTime>) {
  criaMemoria(seiva, 'Enrick prefers short answers, in bullet points', 'pessoa', t0 - 30 * DIA)
  criaMemoria(seiva, 'The beta closes on Friday; priority is approval and mobile', 'agente', t0 - 2 * DIA)
  criaMemoria(seiva, 'Caio handles the contract with Acme', 'agente', t0 - 26 * HORA)
  criaMemoria(teo, 'Never push without asking', 'pessoa', t0 - 34 * DIA)
  criaMemoria(teo, 'Tests run with bun test, at the project root', 'agente', t0 - 20 * DIA)
  criaMemoria(teo, 'Gold is only for "needs you"; the main button is neutral', 'agente', t0 - 3 * DIA)
  criaMemoria(ana, 'Always cite the source with a link', 'pessoa', t0 - 29 * DIA)
  criaMemoria(ana, 'Keep fact and opinion in separate sections', 'agente', t0 - 12 * DIA)
  criaMemoria(rui, 'Costs in reais, with two decimal places', 'pessoa', t0 - 19 * DIA)

  ws.ajustes.cerebro = {
    ...aplicaModelo(REGRAS_CEREBRO_PADRAO, 'desenvolvimento'),
    nuncaGuardar: ['salary'],
  }
  criaPagina(
    'How the team works',
    '# How the team works\n\n**broto.chat** brings people and agents into the same conversations.\n\n## Who does what\n\n- **Seiva** is the right hand: organizes the week and answers "what\'s new"\n- **Teo** takes care of the code and the tests\n- **Ana** does research and always cites the source\n- **Rui** tracks costs and invoices\n- **Bia** tests on mobile before each delivery\n\n## Agreements\n\n- Requests that reach outside the agent\'s computer need your ok\n- Every delivery goes to the Library, with the file and who made it\n- Before asking, the agent reads this wiki\n\nSee also [[style-guide]] and [[beta-deploy]].',
    { tipo: 'pessoa', id: eu.id },
    {
      fixada: true,
      sempre: true,
      tipo: 'empresa',
      resumo: 'Who does what between people and agents, and the team agreements',
      tags: ['team'],
      criadoEm: t0 - 38 * DIA,
      atualizadoEm: t0 - 2 * DIA,
    },
  )
  criaPagina(
    'Style guide',
    '# Style guide\n\n> Write like you are talking to a colleague, not like a manual.\n\n- Short sentences. Result first, details after.\n- No jargon when the person does not code.\n- Dates written out: _Friday, December 12_.\n- Amounts in reais, with two decimal places.\n\n## In messages\n\n- Start with what changed\n- Use lists for three items or more\n- Never say "as an AI"',
    { tipo: 'pessoa', id: 'p-marina' },
    {
      tipo: 'empresa',
      resumo: 'Short sentences, result first, no jargon, amounts in reais',
      tags: ['writing'],
      criadoEm: t0 - 30 * DIA,
      atualizadoEm: t0 - 9 * DIA,
    },
  )
  criaPagina(
    'Beta deploy',
    '# Beta deploy\n\nThe beta ships **on Fridays**, after Bia approves the mobile test.\n\n1. `bun test` at the root, all green\n2. `bun run build`\n3. Bia runs /mobile-test\n4. Teo publishes and posts in #launch\n\nIf something breaks, roll back to the previous version and tell #general. Who answers for the beta: Enrick.',
    { tipo: 'agente', id: teo.id },
    {
      tipo: 'runbook',
      resumo: 'Ships on Fridays, after the mobile test; roll back if it breaks',
      tags: ['deploy', 'beta'],
      setorId: setorProduto.id,
      editorTipo: 'pessoa',
      editorId: eu.id,
      criadoEm: t0 - 15 * DIA,
      atualizadoEm: t0 - 3 * HORA,
      proposta: {
        titulo: 'Beta deploy',
        resumo: 'Ships on Fridays, after the mobile test and a green build on CI',
        corpo:
          '## When to use\n\nEvery Friday, to publish the beta.\n\n## Step by step\n\n1. `bun test` at the root, all green\n2. `bun run build`\n3. Wait for CI to turn green\n4. Bia runs /mobile-test\n5. Teo publishes and posts in #launch\n\n## How to know it worked\n\nThe new version shows up in Settings › About.\n\n## If it goes wrong\n\nRoll back to the previous version and tell #general.',
        motivo: 'Last Friday the build passed locally and broke on CI; it is worth waiting for CI.',
        agenteId: teo.id,
        em: t0 - 50 * MIN,
      },
    },
  )
  criaPagina(
    'Clients',
    '# Clients\n\n- **Estúdio Norte**: talks to Seiva; prefers a summary on Mondays\n- **Caio (contract)**: follow-up scheduled; review the renewal clause\n- **Padaria Flor**: quote with Rui, in reais\n\nUpdated by Seiva from the conversations. Details on each one in [[how-the-team-works]].',
    { tipo: 'agente', id: seiva.id },
    {
      tipo: 'cliente',
      resumo: "Estúdio Norte, Padaria Flor and Caio's contract: what we agreed",
      tags: ['clients'],
      criadoEm: t0 - 6 * DIA,
      atualizadoEm: t0 - 26 * HORA,
    },
  )
  criaPagina(
    'Risky actions need an ok',
    "## Rule\n\nEvery agent asks a person for an ok before acting outside its own computer: sending email, publishing, paying, deleting.\n\n## Why it exists\n\nAn agent can misunderstand. The ok costs seconds and prevents the damage.\n\n## Where it applies\n\nAll agents and all conversations.\n\n## If it is broken\n\nSomething goes out in the team's name without anyone seeing it. See [[local-sqlite-first]].",
    { tipo: 'pessoa', id: eu.id },
    {
      tipo: 'regra',
      resumo: "Outside the agent's computer, only with a person's ok",
      tags: ['approval'],
      criadoEm: t0 - 33 * DIA,
      atualizadoEm: t0 - 10 * DIA,
    },
  )
  criaPagina(
    'Local SQLite first',
    '## Context\n\nWe wanted broto.chat to run on a laptop without installing a database.\n\n## Decision\n\nSQLite in a single file, instead of Postgres.\n\n## Alternatives\n\nPostgres on Docker: one more step for whoever installs it.\n\n## Consequences\n\nA single process; for multiple servers, we will have to rethink.',
    { tipo: 'pessoa', id: eu.id },
    {
      tipo: 'adr',
      resumo: 'Database in a single file to install with nothing else',
      tags: ['database'],
      criadoEm: t0 - 36 * DIA,
      atualizadoEm: t0 - 36 * DIA,
    },
  )
  criaPagina(
    'Composer disappears behind the keyboard',
    "## Symptom\n\nOn the iPhone, with a thread open, the message field stayed behind the keyboard.\n\n## Root cause\n\nThe footer did not respect the screen's safe area.\n\n## Fix\n\n`padding-bottom: max(12px, env(safe-area-inset-bottom))`.\n\n## How to avoid it\n\nTest on mobile before every Friday, see [[beta-deploy]].",
    { tipo: 'agente', id: bia.id },
    {
      tipo: 'bug',
      resumo: 'The iPhone safe area hid the field with a thread open',
      tags: ['mobile'],
      setorId: setorProduto.id,
      criadoEm: t0 - 2 * DIA,
      atualizadoEm: t0 - 2 * DIA,
    },
  )
  criaPagina(
    'Mobile tests are manual',
    '## Description\n\nThe mobile test depends on Bia running it by hand.\n\n## Impact\n\nEvery Friday stalls if she is busy.\n\n## Suggestion\n\nAutomate with Playwright at 390 px.\n\n## Status\n\nOpen.',
    { tipo: 'agente', id: teo.id },
    {
      tipo: 'divida',
      resumo: 'Friday depends on a manual test; automate at 390 px',
      tags: ['tests'],
      criadoEm: t0 - 5 * DIA,
      atualizadoEm: t0 - 5 * DIA,
    },
  )
  criaPagina(
    'Anthropic',
    '## What it is for\n\nThe brain of almost all agents.\n\n## How it connects\n\nKey in ANTHROPIC_API_KEY, kept in the vault.\n\n## Mapping\n\nOpus for research, Sonnet for day to day, Haiku for sales.\n\n## Known issues\n\nPer-minute usage limit at peak hours.',
    { tipo: 'pessoa', id: eu.id },
    {
      tipo: 'integracao',
      resumo: 'Brain of the agents; key in the vault; per-minute limit at peak',
      tags: ['ia'],
      criadoEm: t0 - 200 * DIA,
      atualizadoEm: t0 - 200 * DIA,
    },
  )
  criaPagina(
    'Delivery',
    '## Meaning\n\nA file that an agent finished and left in the Library.\n\n## Example\n\n"Ana made the delivery of the competitor radar."',
    { tipo: 'agente', id: seiva.id },
    {
      tipo: 'glossario',
      resumo: 'Finished file that an agent leaves in the Library',
      criadoEm: t0 - 20 * DIA,
      atualizadoEm: t0 - 20 * DIA,
    },
  )
  criaPagina(
    'Spending cap per agent',
    '## Rule\n\nNo agent goes over US$ 30 a month unless someone raises the limit.\n\n## Why it exists\n\nIn November Ana spent double on a research task that got stuck in a loop.\n\n## Where it applies\n\nAll agents with a paid model.\n\n## If it is broken\n\nThe monthly bill blows up without anyone noticing.',
    { tipo: 'agente', id: rui.id },
    {
      tipo: 'regra',
      estado: 'suggested',
      resumo: 'US$ 30 limit per agent per month',
      tags: ['costs'],
      setorId: operacoes.id,
      criadoEm: t0 - 40 * MIN,
      atualizadoEm: t0 - 40 * MIN,
    },
  )

  for (const [i, h] of HABILIDADES_PRONTAS.slice(0, 3).entries())
    criaHabilidade({ ...h, usos: [14, 6, 3][i] ?? 0, criadoEm: t0 - 40 * DIA })
  criaHabilidade({
    nome: 'weekly-costs',
    titulo: 'Weekly costs',
    descricao: 'Taught to Rui',
    instrucao:
      '1. Add up the AI cost per agent over the last 7 days.\n2. Compare it with the previous week.\n3. Write weekly-costs.md with the table and where to save.\n4. Post the summary in #general.',
    agenteId: rui.id,
    usos: 4,
    criadoEm: t0 - 18 * DIA,
  })
  criaHabilidade({
    nome: 'mobile-test',
    titulo: 'Mobile test',
    descricao: "Bia's script for each new screen",
    instrucao:
      '1. Open the screen on the iPhone and on Android.\n2. Test keyboard, scrolling and safe area.\n3. Open one task per problem, with steps and a screenshot.',
    agenteId: bia.id,
    usos: 9,
    criadoEm: t0 - 9 * DIA,
  })
}
