# 0165. Server routes by folder: each area in one file, discovered through a generated list

- Status: accepted
- Date: 2026-12-17
- Related: 0087 (project contract and ratchet), 0093 (scaling to 50 agents)

## Context

`apps/server/src/app.ts` has about 9,200 lines and almost 290 route and middleware registrations in
a single function, `criaApp`. Of the last 200 commits, 58 touched it. With dozens of agents working
in parallel (ADR 0093), every new feature opens a branch on the same root: PRs conflict with each
other, each rebase spends context, and the agent reads thousands of lines to find where to fit a
route.

The rule we want is the one any code that scales to many authors follows: new work creates isolated
files, found by convention, instead of editing a shared file. A new feature does not edit `app.ts`.

One constraint weighs on the choice of discovery: the server runs in four ways, and three of them are
a compiled binary.

- `bun apps/server/src/main.ts` (development and the Docker image);
- `bun build src/main.ts` (the package's `build`);
- `bun build --compile` in `scripts/build-release.ts` (the VPS server);
- `bun build --compile` in `apps/desktop/scripts/empacota.ts` (the server inside the desktop app,
  for Mac, Windows and Linux).

In the compiled binary there is no `src/rotas` folder to list: a runtime glob (`readdir`,
`Bun.Glob`, `import()` with a built path) finds nothing, or finds something only on the machine of
whoever compiled. Only a static `import` is guaranteed to enter the bundle.

## Decision

### Where each thing lives

| Path | What it is |
| --- | --- |
| `apps/server/src/rotas/<area>.ts` | One route area (vault, wiki, preferences...). One file per area. |
| `apps/server/src/rotas/indice.ts` | Generated list of the areas. Nobody edits it by hand. |
| `apps/server/src/http/pedido.ts` | What every request shares: `Vars`, `ComQuem`, `ErroPedido`, `corpo`, `exigeJson`, `doWs`. |
| `apps/server/src/http/permissoes.ts` | `criaPermissoes({ db, avisa })`: who can do what and who sees what. |
| `apps/server/src/http/contexto.ts` | The `Contexto` type, what each area receives. |
| `apps/server/src/http/registro.ts` | `registraRotas(ctx)`: calls each area of the list, in its order. |
| `scripts/gera-rotas.ts` | Generates `indice.ts` (`bun run rotas`). |

### What an area exports

A single function, always with the same name:

```ts
import { corpo, doWs, ErroPedido } from '../http/pedido'
import type { Contexto } from '../http/contexto'

export function rotas({ w, db, avisa, exige }: Contexto) {
  w.get('/coisas', (c) => c.json(db.coisas(c.get('workspace').id)))
}
```

- `w` is the workspace router: the path is relative to `/api/w/:ws`, and whoever gets there has
  already passed the entry (session person, workspace member, loaded keys). `c.get('pessoa')`,
  `c.get('workspace')` and `c.get('cargo')` are always filled in.
- `app` is the root, for public routes or routes outside a workspace (`/api/...`). It goes through
  the global middlewares (log, per-IP limit, security headers, body limit and disk lock).
- Zod schemas, constants and the area's state (a limiter, a cache) stay in the file itself, inside
  `rotas` or at the top of the module.

### How it receives dependencies

Through the `Contexto`, built once in `criaApp` and passed to all areas. It has the root and the
workspace router, `cfg`, `db`, `cifra`, `log`, `erros`, `avisa` and everything from
`criaPermissoes` (`exige`, `permissoes`, `visao`, `visaoDe`, `leitor`, `doEscopo`,
`notasDoEscopo`, `eventoNoEscopo`, `registraMudancaDaTela`, `exigeGerencia`, `exigeNoCanal`,
`exigeFalar`, `entregasPara`...).

The pure helpers (`corpo`, `ErroPedido`, `doWs`, `exigeJson`) the area imports directly from
`http/pedido.ts`: they do not depend on the built server.

When an area needs something that still lives inside `criaApp` (the engine, the machines, the
schedule), the step is to pull that something out into its own module or add it to the `Contexto`,
in a commit just for that, before moving the area. Never a loose parameter for a single area.

### Common helpers that left `criaApp`

They left without changing behavior. The comments stayed here, because a new file is born without
comments:

- `corpo` reads the JSON and validates it with zod; invalid becomes 400 with the zod message.
- `exigeJson` exists against login CSRF: a form from another site can only send `text/plain`,
  form-urlencoded or multipart without a preflight, so login accepts only `application/json`.
- `doWs` returns 404 when the record does not exist or belongs to another workspace.
- `leitorDe` is the rule that cuts runs and requests from other people's conversations, the same in
  `/eventos` and in the routes: does the person take part in the conversation? do they decide the
  agent's requests? Seeing the whole work of someone else's conversation is only for whoever decides
  the requests.
- `conversaDaExecucao` returns `undefined` when the run was deleted: the delivery stays only for
  whoever decides.
- `visaoDe` is what the person sees (scope, sectors, agents); the agents of their conversations
  always come in. `doEscopo` keeps what belongs to no agent (a task only for people, a skill for the
  whole team). `notasDoEscopo` gives the sector notes only to whoever sees the sector.
  `eventoNoEscopo` shows in the audit what the person did and what involves an agent they see.
- `registraMudancaDaTela` puts the change made on screen in the same history as the right hand's.
- `http/arquivo.ts` (`nomeDeAnexo`, `tipoDeAnexo`, `cabecalhosDeArquivo`): the stored name loses the
  folder, the control characters and the ones Windows does not accept, and is kept to at most 120
  characters. The stored type is the browser's when it looks like a type, otherwise the extension's.
  On the way back, HTML and SVG go as text so they run nothing; with no known extension, it goes as
  text only if the content is text, otherwise as binary to download; the name goes with the
  extension, so the downloaded file does not become an untyped "file".
- `chaves.ts` (`SEGREDOS`) and `chaves`, `carregaChaves`, `ambiente` in the `Contexto`: the workspace
  secrets the key vault accepts. Without `VOZ_*`, the transcription of voice messages uses the
  OpenAI or Groq account (ADR 0077); without `BRAVE_API_KEY` or `SEARXNG_URL`, the agents' web search
  goes through DuckDuckGo (ADR 0074). The decrypted keys stay only in memory.
- `http/esquemas.ts`: the schemas and validations that more than one area uses (agent, policy, SSO,
  routine). The routine as the screen sees it goes without the address secret, which only comes out
  in `url`, once; a webhook's secret is 24 random bytes in base64url. Of the SSO, whoever does not
  manage the settings sees only whether it is on. `contaIaId` null on the agent goes back to the
  automatic account (ADR 0029). A "local only" agent never uses the cloud, neither as brain nor as
  fallback. Fallbacks go in order of attempt, without repeating the same model on the same account.
- `conversaVisivel` (in `criaPermissoes`): the workspace conversation the person takes part in, or
  404, the same as for a conversation that does not exist.

### How the registry finds the files

Through a generated list, checked in the test:

1. `bun run rotas` reads `apps/server/src/rotas/*.ts` (except `indice.ts` and the `.test.ts`) and
   writes `rotas/indice.ts`: one `import { rotas as <area> }` per file and the `AREAS` list, in
   alphabetical order.
2. `scripts/rotas.test.ts` generates it again and compares with the file. A new area without an
   updated list, or a hand-edited list, breaks `bun test` (and CI) with the message to run
   `bun run rotas`.
3. Since they are static `import`s, the list enters the binary in all four ways of running.

The runtime glob was discarded because of the binary constraint. A bundler plugin that generated the
list on the fly would solve the binary, but not `bun src/main.ts` without a build, and it would be
one more piece in every packaging.

### Background work of an area

An area with a clock or with something that `main.ts` calls (checking accounts at startup, sending
the scheduled ones) returns that work in an object: `return { confereEnderecosContasIa }`. The clock
itself goes through the `relogios` of the `Contexto`, the same one the `encerra()` of `criaApp`
stops. `registraRotas` gathers what the areas return and hands it back to `criaApp`, which passes it
on as before. The generated list is a tuple, `[...] as const satisfies readonly Area[]`, so the type
of what each area returns reaches `criaApp` (`Fundo`): in a plain array TypeScript collapses the
union and keeps only the area that returns nothing. A name that no area returns breaks the
typecheck.

### Registration order

The Hono router runs the handlers in the order they were registered, and a path with a parameter
(`/x/:id`) can catch another's request (`/x/novo`) registered later. So:

- The areas come in after all the routes still in `app.ts` and before
  `app.route('/api/w/:ws', w)`, the JSON 404 of `/api/*` and the web files. `app.route` copies the
  routes of `w` at the moment it is called: whatever came in after would not exist.
- Among themselves, the areas come in alphabetical order.
- An area owns a prefix: no path of it may match another area's or a route that stayed in `app.ts`.
  Before moving, check with `grep` that the prefix is only theirs.
- Global middleware stays in `app.ts`, which defines its order. An area's middleware only applies to
  its prefix (`w.use('/coisas/*', ...)`) and stays in the area's file.

### The lock

The `rota-fora-da-pasta` rule in `broto.json` counts route registrations by verb (`app.get(`,
`w.post(`, `app.on(`...) in `apps/server/src`, outside `rotas/` and the tests. The ratchet (ADR 0087)
stores how many each file already had: the number only goes down, and a new file starts at zero. A
new route in `app.ts` breaks the verification; moving an area calls for `bun run verificar --descer`
in the same PR.

Decision of December 2026, on closing #742: the rule counts only routes. Middleware (`app.use(`,
`w.use(`), mounting (`app.route(`) and the leftover paths with `*` (the JSON 404s and the web files,
`app.all('/api/*', ...)`, `app.get('*', ...)`) do not count: they are the registrations this
decision says stay in `app.ts`, and counting them left the ratchet stuck at 12 forever. With the rule
this way, its ratchet is empty and any real route outside `rotas/` breaks the verification.

### Why what left `app.ts` in the first areas

- `rotas/erros.ts`: each person counts at most 30 errors per minute, so nobody pushes the real
  errors out of the log. Only owners download the report.
- `rotas/cofre.ts`: on PATCH, the schema defaults do not overwrite what did not come in the body. An
  item's value stays only in the audit; the change history keeps what can be seen and reverted. The
  item's history says who stored, changed and used it.
- `rotas/wiki.ts` (also `/cerebro/*`): a note written by a person also carries no secret, and the
  reason comes back in the message. The search is the same as the agents', with the suggested ones
  for whoever reviews. The review accepts or discards what an agent suggested; "still valid"
  confirms without changing the text and resets the review warning. Export gives Markdown with
  frontmatter (opens in Obsidian); import creates or updates by the note's address.
- `rotas/tarefas.ts`: archiving the done ones touches only the tasks in the person's scope, like the
  list (#700). Starting over resets the loops by itself: the person looked and said to go on.
- `rotas/entregas.ts`: the delivery of someone who does not see it gives 404, in the archive and in
  the pin (#675).
- `rotas/push.ts` (`/api/push/*`, #478): the public key is the server's; the subscription is each of
  the person's devices'. The native mobile app stores the device's Expo token with the `expo:`
  prefix.
- `rotas/uso.ts`: the aggregate sums by model, agent and AI account, with the cost estimated by the
  price table and its version. The account shows only by nickname, never email, key or the end of
  the key. Without a stored brain or without a known price, only the tokens.
- `rotas/auditoria.ts`: the list reads more than it shows, because in the restricted scope part of
  the events is left out. The export carries the events of the requested period, in the requester's
  scope, without secrets.
- `rotas/convites.ts` (`/api/convite/*` and `/convites`): the invite link is public and shows whose
  it is; accepting asks for an account. The per-IP limit of `/api/convite/*` stays global, in
  `app.ts`.
- `rotas/pessoas.ts` (`/pessoas` and `/membros`): leaving the team is always possible; removing
  someone else is for owners and admins.
- `rotas/telegram.ts` (ADR 0071): when turning the bot on fails, the raw message does not come back,
  because it may carry the URL with the token.
- `rotas/memorias.ts` (`/memorias/*` and `/agentes/:id/memoria*`): organizing now runs the same
  curation that runs by itself once a day. No path of it matches the other `/agentes/:id/...` routes.
- `rotas/mudancas.ts` (`/mudancas` and `/propostas`, the right hand's history and proposals): whoever
  sees the audit sees all changes; the others, those of the agents they see, those of the routines
  and those made by themselves. Undoing asks for the same permission as doing. A proposal is checked
  whole, with the permissions of whoever applies it, and only then applied in a transaction: if an
  item fails halfway, nothing is left half done. Each item is checked again on the spot, because it
  may depend on a previous one (create the sector and put someone in it). What leaves the database
  (email, app, machine) only happens after everything was saved.
- `rotas/equipe.ts` (`/setores`, `/cargos`, `/equipe/*` and `/agentes/lote`): the sector supervisor
  makes all the sector's agents answer to them. The bulk change (sector, owner, brain, pause) leaves
  as is each agent the person does not manage and returns it in the refused list, with the reason.
  The map shows each channel with its agents and who asked whom for help in the last 24 hours;
  dragging on the map puts the agent in a channel and takes it out of the other, if it came from
  there. Usage per person brings requests, spend, most used agents, how many they look after and how
  many they created, with the limit of each; without "see everyone's spend", only their own row.
  `/agentes/lote` matches no `/agentes/:id` route (there is no two-segment POST).
- `rotas/habilidades.ts`: the SKILL.md format lets the same skill serve other agents (Claude Code and
  the like). Activating a proposal is the person saying they reviewed it; from then on it applies to
  the agents.
- `rotas/gravacoes.ts` (#277, ADR 0031): recording a task only works on this machine's server, and
  the secret filter runs on the server. Approving stores only the skill (proposal, version 1) and
  deletes the raw; discarding deletes the raw, and the trail stores who and when, without content.
- `rotas/time.ts` (`/time/*`): bringing in and taking out the team reads the file again on the
  server, never only in the browser. The Claude Code team of a GitHub repository (`.claude/agents`,
  skills, commands and the `CLAUDE.md`) becomes a broto package, which the screen sends to the
  preview like any team file.
- `rotas/integracoes.ts` (`/integracoes`, ADR 0057): the integration token shows only in the response
  when it is created.
- `rotas/maquinas.ts` (`/maquinas/*` and `/nuvens/*`): the price of each size comes from the
  provider, with the vault key, cached for one hour; without a price, the screen goes on without it.
  Creating in the cloud waits for the VPS to get a public IP and notes it on the machine; with an IP,
  the VPS still installs and connects, and with no signal in 10 minutes the screen says what
  happened. A VPS that does not reach the end leaves "creating" and shows why. The connected machine
  receives the token only once, in the install command. Deleting deletes the VPS first: if the
  provider refuses, the machine stays here to try again. When the team machine leaves, agents without
  their own machine keep only the folder (ADR 0059). The screen snapshot serves the thumbnail (whoever
  wants live opens the VNC); the thumbnail never turns the screen on and, with the screen off or the
  machine out, answers 204. The title of the conversation of whoever uses the screen only goes to
  those who take part in it.
- `rotas/conexoes.ts` (`/conexoes/*` and `/catalogo-apps`): the uses of a connection bring the last
  use and the calls and failures of the last 7 days, and the agents' calls from newest to oldest.
  The catalog leaves out stdio apps when the server has no local command (#691); a local command
  runs in the server process, only when it allows (ADR 0044). The extra headers are checked one by
  one, with no repeated name; the values go to the vault and the names stay on the connection, and an
  empty list deletes the ones there were. An HTTP app only with https://, or localhost for tests and
  local servers. A connection's secrets apply to the destination where they were pasted (for HTTP,
  the address's origin; in a local command, the command and the arguments): if the destination
  changes, nothing that was pasted follows to the new one (#678), and the destination stays in the
  trail without secrets. A catalog app accepts only its own authentication or one of the token modes
  it accepts; a mode that asks for an email (Atlassian) becomes `Basic base64(email:token)`.
  `automatico` goes in open and, if the server refuses without an account (401/403 or a request to
  sign in), switches to OAuth. A custom server without a name keeps the address until it says its own
  name. Whoever uses starts safe: the main one reads and writes (writing asks for ok), the others only
  read, and whoever manages the apps opens more in "Who uses it". Reconnecting signs in again to the same
  account, or swaps token, headers or OAuth app, without losing who uses it or the tool marking; in
  OAuth it forgets the earlier sign-in, and a pasted token does not replace the sign-in. The GitHub
  app's token only goes to GitHub's own MCP server. The person decides that an app tool only reads;
  the server's annotation does not decide (ADR 0047). `liga` stayed in `app.ts` and enters the
  `Contexto`, because the OAuth return and the GitHub app also connect connections.
- `rotas/contasIa.ts` (`/contas-ia/*`, ADR 0028, 0029 and 0053): several accounts per person; the
  credential goes to the secret vault and never comes back, and only the last 4 characters show when
  the key is long enough not to leak too much. A removed account can come back for 10 minutes; after
  that the credential is deleted for good (and the login account leaves `claude` and loses its
  folder). An OpenAI-compatible account saved before the address rule (#1017) stops with a reason in
  Portuguese if the address would be refused today, and comes back by itself if the rule loosens; it
  only touches the ones we stopped ourselves. Each Claude account's login is checked at most every 10
  minutes, because the check runs `claude`. The login is `claude`'s own, on Anthropic's page. The area
  returns `confereEnderecosContasIa`, which `criaApp` runs at startup.
- `rotas/scim.ts` (`/scim` and `/scim/token` of the workspace): the SCIM token shows only once; we
  store the hash. The `/scim/v2` routes of `scim.ts` enter this area when the old module changes.
- `rotas/sso.ts` (`/sso/*`, #688, ADR 0046): the client secret stays encrypted; the test checks the
  issuer discovery. Proof of domain is a TXT record. The area returns `reverificaDominiosSso`, which
  checks the TXT of the proven domains again (#712) every 6 hours: a record that vanished twice in a
  row releases the domain; a network error does not release, so a DNS outage does not take anyone's
  SSO down. No record (ENOTFOUND, ENODATA) counts as a wrong record.
- `rotas/eventos.ts` (`/eventos`, the real time): the view of whoever listens follows the same rule
  as the routes (#593) and is rebuilt when something happens that changes it, or every 30 s. Whoever
  left the team stops receiving at once and the connection closes; when in doubt, it does not
  deliver. Listening and catching up on what was missed happen at the same instant and synchronously,
  with no new notice in the middle of the resend: nothing vanishes and nothing repeats (#694). The
  contract of the panel that the web rereads is in ADR 0051.
  Each notice's filter lives in `avisoVisivel.ts`, one case per type: message and conversation only
  for whoever takes part; a change of a conversation's scope for whoever takes part and sees the
  agent; a scheduled message only for whoever wrote it; meeting and its segments only for whoever
  recorded; a deleted channel or sector goes to everyone (each one removes it from the list), with
  only the id, no name or description. A run and an ok request of someone else's conversation go out
  reserved (id, state, agent); whoever decides the request receives it whole even without seeing the
  agent, because the request is for them (#662). Delivery follows the route's rule (#675): if the run
  was deleted, the conversation cannot be known and only whoever decides sees it. Vault, connections,
  machines, AI accounts, integrations, roles, members and workspace have no owner: the list is the
  same for the whole workspace. The disk lock is for the whole server and goes to everyone. A type
  outside the list (a cast, old data) is not delivered, and a new type without a case breaks the
  typecheck.
- `rotas/rotinas.ts`: a GitHub routine carries the event and, optionally, the owner/repo repository.
  Running now does not touch the schedule: it enters the agent's inbox as a standalone trigger.
- `rotas/aprovacoes.ts` (`/delegacoes` and `/aprovacoes`, the requests between agents and the ok
  requests): the decision body carries what applies to the rest of the work (what can be released and
  is taken back), what the person typed in the `cofre_pedir` card (goes straight to the vault), the
  `perguntar` option, where the person decided (conversation, inbox, phone or notch; recorded in the decision), how
  they approved (hold, key, two steps or tap; an action that cannot be undone asks to hold) and the
  version of the request they saw: an old version decides nothing (#533). The notch only approves
  what is low and reversible; the rest is approved in the app (#655). In `pedir_ajuda_na_tela` the
  person did it and handed it back, and the optional note goes to the agent. Another decision may
  arrive while it encrypts (Conversation and notch): only one stays (#533). The requests of the same
  work that are already waiting go out together. For an app tool, "always" is tied to the fingerprint
  the person saw in the request (ADR 0047); if the definition changed by the click, or there is no
  fingerprint, it approves only this time. "Always approve" also applies to the equal requests
  already waiting: same tool, same agent, same fingerprint (ADR 0061).
- `rotas/execucoes.ts`: the detail says why a run happened and what it did (inbox events, steps,
  effects and requests). It is the whole work: of someone else's conversation, only whoever decides
  the agent's requests sees it (#662). Saving the run as a skill (#996) creates a proposal, which the
  person reviews and activates, with the same rule as the detail (#675): outside the scope or of
  someone else's conversation, as if it did not exist.
- `rotas/caixa.ts` (`/inicio`, `/caixa/*`, `/operacao/*`, `/servidor/saude` and `/resumo/*`): the
  home gathers what needs the person, who is working and what went out. The ok requests the person
  decides come from the owner, the sector or the permission; with nobody looking after the agent,
  whoever can approve any agent sees them. Proposals go to whoever manages agents or settings and to
  whoever asked for the change. The server health brings version, backup, HTTPS, disk and the
  workspace's machines. The person's inbox shows deliveries, reviews and wiki only of what they see
  (#677). The operations panel brings capacity, who does what, the queue in order and the projects'
  contracts; a project's loop brings deliveries per week, reverts, contract and what is missing to
  merge on its own. The welcome-back summary (#293) only reads the inbox and stores visit and dismissal
  per device: on the first time on a device there is no "away" to summarize; conversation (direct and
  threads) the person reads in the conversation, and the summary stays with what happened to the
  work. Repeating the dismissal on the same device in under 1 minute does not generate another trace
  (#377).
- `rotas/agentes.ts` (`/agentes`, `/agentes/:id/*`): each fallback with an account needs an account
  of this workspace, of the same provider. Without hat or color at creation, the default is a pair
  nobody uses in the workspace (#888, #910), and the face is automatic, one of the least used. On
  PATCH, the full schema's defaults do not overwrite what did not come. Autonomy is governance:
  looking after the agent is not enough, it needs the dedicated permission. Switching provider drops
  the pinned account, which belonged to the other. Duplicating copies style, instructions, brain and
  access, without memory or conversations. The earlier versions of the instructions come from newest
  to oldest. No path here matches `/agentes/lote` (team) or `/agentes/:id/memoria*` (memories).
- `rotas/conversas.ts` (`/conversas/*`, `/conversa-rapida`, `/cartoes/*`, `/mensagens/*` and
  `/anexos/:id`): a channel name is stored without #, lowercase and with a hyphen in place of
  spaces, and a name that already belongs to another channel is refused (#703). The notch's quick
  conversation (ADR 0049) is one per person and workspace, direct with Seiva. In the cards (ADR 0032)
  the screen sends only `{acaoId}` and the server executes what it stored; repeating does not repeat
  the effect, and approving does not execute: it leads to the approval card, with the person's
  autonomy applying. The visible scope (#294) only narrows here; widening goes through the card
  (#166). The agent must be from this workspace and in the conversation; only what departs from the
  default is stored, and nobody touches those above them (only the owner changes the exceptions of
  admins and owners). Editing your own message makes the agent that has not answered yet read the new
  version. The search (ADR 0067) looks only at the messages the person sees, with author and
  conversation filters. Answering an options card (ADR 0064) stores the choice once and sends it to
  the agent as the person's message, through the same route as whoever writes. In polls (ADR 0078)
  each person votes, an empty list removes the vote, and the poll closes at the deadline (checked
  every minute and once at startup) or when everyone voted; the result goes back to the agent as a
  message, and if the message does not go out the card goes back to open. Redoing makes the agent
  answer again the last request of the conversation or thread. Export gives the conversation in
  Markdown, oldest to newest, in pages up to 10 thousand. Attachments (ADR 0068) go up first, raw,
  and go in the message by id; the raw body stops a form from another site from sending without a
  preflight; an image opens on screen and the rest only downloads.
- `rotas/voz.ts` received `/voz`, `/voz/transcreve` and `/voz/dicionario/*`: the status says whether
  speech becomes text in this workspace, with which engine and how the local models are doing.
  Choosing the engine is for whoever looks after the AI keys, as with `VOZ_URL`; only in key mode
  does the text replace the stored key, null deletes and without the field the existing one stays.
  Dictation sends WAV, which becomes text and goes back to the field, with nothing stored; the raw
  audio body stops a form from another site from sending without a preflight. The dictionary gives
  the engine the names it hears and that the notes write correctly. The voice engine and the
  transcription stay in `app.ts` (meetings and messages also use them) and arrive through the `voz`
  of the `Contexto`; the local model only reads PCM WAV.
- `rotas/mensagens.ts` (`POST /conversas/:id/mensagens`, `/conversas/:id/agendadas` and
  `/agendadas/*`): a person's message checks permissions, stores, notifies and wakes whoever answers;
  the route uses the request and the scheduled ones use the person and role read from the database.
  The id comes back right after storing, before the rest, so the caller keeps the id even if the rest
  fails. If the screen already transcribed through dictation, its text counts; otherwise the server
  tries. Whoever will answer is checked before storing. The trail stores only the fact and the ids,
  never the text. `/habilidade` at the start makes the request carry the saved steps, and the
  attachments go on one line at the end. In a direct conversation the agent answers; in a channel,
  whoever was called with @ or by name ("Max, refine this"), adjusted by each agent's mode: the
  message that calls someone wakes only those called, and "always" applies to the message with no
  one called (before, a message to two woke all 13 in the channel). With nobody called, whoever is
  already in the conversation answers (the thread, or the channel in the last hours). Consecutive
  messages become a single run in each agent's inbox. The origin (ADR 0049, today only the notch) goes
  to the trail; the files are those already sent by this person in this conversation (ADR 0068); in
  the voice message (ADR 0077) the audio is one of the attachments and the text comes from the
  transcription. The scheduled ones go through the same checks when scheduling and again when
  sending, as the person and with their current permissions; trying again puts it back in the queue
  for 1 minute later; with the disk almost full the scheduled one waits instead of going out half
  done; it is marked before sending, so only one server sends, and the one that already went out stays
  sent even if the rest of the send fails. The area returns `enviaAgendadas`.
- `rotas/reunioes.ts` (`/reunioes/*`, `/agenda/*` and `/api/agenda/google/volta`): each person's
  Google calendar is read-only, with the key encrypted per person; the Google return is public (the
  one returning is the browser) and the state is valid once and only in the same browser. A calendar
  that is off or down does not block the meeting. Meetings are recorded by the desktop app,
  transcribed in segments and summarized at the end. Other people's meetings do not even show up. The
  summary before an event (of the previous meetings of the same series, with the same title or with
  someone in common, last 90 days, up to 5) is stored for 1 hour and becomes the start of the notes if
  the person opened it. The standalone question goes to the main agent without tools and gives null
  without a real AI; without AI, the summary joins the notes and the lines. What the voice engine has
  not yet transcribed gets a last chance before the notes. The AI-suggested title only replaces the
  automatic one, never the person's. Each format stores its version, the next steps become actions
  (and tasks, if the person wants), and the format used last time in the series applies again. At
  meeting time, whoever has the calendar on is notified and the app offers to record with one tap (the
  area returns `avisaReunioesComecando`); recording an event, the meeting carries its name, link and
  participants. Marking an action done also marks it in the notes text; the action becomes a board
  task, which the agents see. Asking for a change in the notes returns the proposal without saving,
  for the person to see the difference and apply; swapping a name the transcription got wrong swaps
  it in the transcription and in the notes and puts it in the dictionary; edited notes carry the next
  steps along. Each segment is WAV from the microphone (me) or from the call sound (others), stored
  before transcribing; if the engine fails, it stays pending and is tried again every minute, up to
  `TENTATIVAS_DO_TRECHO`. What the engine invents in silence goes out first; without headphones, the
  microphone repeats the speaker, and only the echo goes out, word by word, against the call sound of
  the same hour. The end of what each side said gives context and language to the engine. Redoing the
  transcription runs in the background, in order and with the same cleanup, and only replaces the old
  one if the new one does not lose too much. A server that went down in the middle of a summary
  finishes at startup. The audio stays `DIAS_DO_AUDIO_DA_REUNIAO` days after the end. Ending stops
  accepting segments and starts the summary. `/reunioes/acoes` come before `/reunioes/:id` inside the
  area.
- `rotas/workspace.ts` (`/`, `/previa`, `/exportar` and the workspace's `DELETE /`): to outside apps
  goes only the name, so their messages show who wrote. A domain that left the SSO is free for
  another workspace to prove (#688). The history stores what the screen changed, except the SSO, which
  has a secret and its own screen. The new color repaints everyone's app with the workspace open.
  The backup carries the vault without the values, which only exist encrypted on this server.
  Deleting stops first whatever is running. The link previews (ADR 0063) stay in `app.ts`, which
  builds the reader without internal network, and arrive through the `Contexto`.
- `rotas/oauth.ts` (`/api/oauth/retorno`): the return of a connection's OAuth sign-in is public,
  because the one returning is the browser.
- `rotas/gancho.ts` (`/api/gancho/:token`, ADR 0081): a watch's return link is public, protected by
  the address secret.
- `rotas/gatilho.ts` (`/api/gatilho/:token`): the routine's webhook trigger is public, protected by
  the address secret. Whoever resends the same delivery (GitHub, Stripe, queues) sends the same id,
  and the routine runs only once.
- `rotas/v1.ts` (`/api/v1/*`, ADR 0057): outside apps write in the channels with their own token, up
  to 60 messages per minute per integration, so a bot does not flood the channel. A failure counts
  toward the per-IP limit (the same as `/api/gatilho`), so trying tokens does not pay off. Whoever was
  marked with @ (and whoever answers everything in the channel) reads and answers there, as in a
  person's message.
- `rotas/servidor.ts` (`/api/servidor/*`, ADR 0058): only the owner of the first workspace (the
  server owner) sees and updates the version; on a server with open signup, whoever arrives later does
  not touch it. The server's backup and disk (the health points here) are also only theirs. The
  updater and its clock stay in `app.ts`.
- `rotas/maquinaPrograma.ts` (`/api/maquina/*`): installing a machine uses the script and the program
  served from right here, in a single file. The `programa.json` says which program is current, so the
  machine compares it with its own and updates itself (#466). The program folder (`DIR_MAQUINA`)
  stays in `app.ts`, because the path comes from `import.meta.dir`, and arrives through the
  `Contexto`.
- `rotas/sistema.ts` (`/api/sistema/estado` and `/api/sistema/copia`): routes that only the desktop
  app that started this server opens, through the `APP_TOKEN` (`doApp`, which stays in `app.ts` and
  arrives through the `Contexto`). The database backup goes to a folder the app chose (the nightly
  backup or "copy now").
- `rotas/mcp.ts` (`/api/mcp/*`): the tools bridge to the agents' Claude Code and each person's
  connector. The connector accepts a personal token (`brt_…`) in the header or at the end of the
  address, because claude.ai does not let you put a header on a connector; each tool calls the API
  itself with the token, so it applies exactly what the person can do. The per-IP limit of
  `/api/mcp/*` stays global, in `app.ts`.
- `rotas/conta.ts` (`/api/conta/*`, `/api/workspaces` and `/api/sistema/entrada-local`): the first
  workspace is born with the #geral channel and an agent ready to chat. Without an invite, signup only
  works on first access or with open signup (local address or `CADASTRO_ABERTO`). A 2FA code already
  used (or spent by another request) counts as wrong. Whoever is already inside confirms the password
  (and the code, when asked) with the same attempt limit as login, so a stolen session cannot test
  passwords without waiting (#577). Changing the password with 2FA on also asks for the code; the
  "forgot password" link requested earlier stops working (#710), the open phone QR too, and whoever
  had the old password in another browser is signed out; personal tokens stay (scripts keep running),
  unless the person asks, and the screen says how many stayed. Deleting your own account (#635, LGPD)
  asks for the password (and the code, with 2FA) and only works if no workspace is left without an
  owner with people inside; where the person is the only owner and the only member, the workspace goes
  away too, and the check, the exits and the deleted account go in a single transaction. Tokens do not
  expire on their own; over HTTP outside the machine and the tailnet the token travels in the clear
  and the screen asks for HTTPS. With 2FA on, changing the authenticator only after turning it off,
  which asks for the password and the current code; the code that turned it on does not work to sign
  in right after. Signing in to this computer without a password (#356) is off by default, only on
  loopback and with a single-use ticket (60 s) that the app requests with the `APP_TOKEN`. Pairing the
  phone (#481): only a browser session issues the 2-minute single-use ticket, stored only in memory
  and only by hash; each person has at most 5 QR codes valid, and the sixth drops the oldest; the
  ticket goes in the address fragment (`/parear#bilhete=`), which does not reach a server or proxy
  log; viewing the QR link (#1049) only shows who will sign in, without spending the ticket, and a
  request from another site cannot read the ticket; the phone app receives the session in the
  response, to store it in the device vault. Only the owner receives the warning of a server without
  HTTPS (#460). `seguro`, `eu` and the old SSO, SCIM and password routes stay in `app.ts`.
- `rotas/saude.ts` (`/api/health` and `/api/metricas`): the local metrics go out in Prometheus text
  and only with the server token, never without it. The "disk full" screen asks the health whether it
  can go back yet.
- `rotas/senha.ts` (`/api/conta/esqueci` and `/api/conta/redefinir`, #710), which was `rotasSenha` in
  `recuperaSenha.ts`: the way back for whoever does not know the password, such as the accounts
  created by SSO before #688. The link goes by email as `…/redefinir-senha#t=<token>`; the token after
  the `#` never reaches a server or proxy log nor the Referer. The response is the same whether the
  account exists or not, goes out without waiting for the send (the same time with or without an
  account), and every request counts toward the limit, so nobody fills someone's inbox or sweeps
  emails. Resetting changes the password once and signs out, from all browsers, whoever was inside
  with the old password; it does not open a session, the person signs in the normal way, with 2FA if
  they have it. `PedidosDeSenha` stays in `recuperaSenha.ts`: the link is valid for 30 minutes and
  once, each person has only one (the new one deletes the previous), and only the token's hash is
  stored, in the process memory. Restarting the server deletes them all, and the person requests
  another. With more than 10 thousand requests valid, the oldest go out first.
- `rotas/scim.ts` received `/scim/v2/*` (the `rotasScim` of `scim.ts`, which now keeps only
  `hashTokenScim` and `novoTokenScim`): only `atributo eq "valor"` filters are accepted, the only one
  providers send in practice. The one speaking is the workspace's provider, through the token.
  Deactivating or deleting removes from the team, but the owner stays: ownership is transferred on the
  screen. A person who exists on the server only appears to the workspace where they are or were a
  member; whoever left also shows in the email search, so the provider reactivates instead of
  duplicating. An account that already exists on the server only enters if the workspace proved the
  email's domain (#709), otherwise any owner would pull in the account of someone who belongs
  elsewhere. Whoever comes from the provider has no password that works here and signs in through SSO;
  the account created by this provider signs in through its SSO without the person turning it on
  (#688). Entra sends `{path:"active", value:"False"}` and Okta `{value:{active:false}}`. Groups are
  sectors; removing with a filter in the path is `members[value eq "id"]`, and the sector stays
  (agents and rules live in it), only without the provider's people.
- `rotas/sso.ts` received `/api/sso/*` (the `rotasSso` of `rotasSso.ts`, which now keeps only
  `SEGREDO_SSO` and `workspacesDoDominio`; ADR 0046, #688, #708, #712): whoever the provider confirms
  (OIDC or SAML) enters the workspace through the identity already linked (origin and subject), or
  only through the email of a domain the workspace proved: an account created by this SSO (or by its
  SCIM) enters, an account that already existed without a link is refused (the person links with the
  password) and a new account is created if provisioning is on; afterwards they become a member, and
  the provider's groups become roles and sectors. The link only holds while the account's domain
  belongs to this workspace. Linking the SSO to your own account is up to the signed-in person
  (password and 2FA already passed), a member, with an email of a proven domain, and only by POST from
  the screen (Lax session cookie and `Sec-Fetch-Site`), because whoever controls the provider claims
  any email; the provider's email must be the account's. The login is tied to the browser that
  started: in OIDC the state goes in a cookie (one per login, so two tabs do not cancel each other);
  in SAML the RelayState carries a secret that also goes in a cookie, and the ACS only accepts the
  response when both match, so a response pushed to another person's browser fails (login CSRF). The
  SAML provider's POST is cross-site, so that cookie is SameSite=None and Secure; over plain HTTP,
  without SameSite, only for local use. There is one SAML client per workspace, rebuilt when the
  settings change, and broto's metadata does not depend on the provider. Discovery says which
  workspace serves the email before sending to the SSO, and a single start serves both protocols.
- `rotas/github.ts` (`/github-app/*` of the workspace and `/api/github-app/:ws/webhook`), which was
  the `rotasGithubApp` of `githubApp.ts` (the rest of the module stays there: manifest, JWT,
  signature and the constants): the installation token (about 1 hour) is generated on demand and
  stored only in memory, and simultaneous requests share a single issuance. The screen sends the
  manifest in a form; GitHub comes back with the code, which becomes credentials in the vault. After
  installing, the return only holds if GitHub confirms the installation is of this app. Testing issues
  the token and lists the repositories, without the token leaving the server; disconnecting asks
  GitHub to remove the installation and deletes the credentials. The webhook has no session: per-IP
  limit, body ceiling, one refusal trail per minute per workspace, valid only with the right HMAC
  signature (without it, 401 and a trail) and a signed delivery resent is not valid again. Installing
  turns on the GitHub tools for the agents, and each event goes to the GitHub routines to decide. The
  area returns `{ token, estado }`; `criaApp` passes it on to the `Contexto` and to `main.ts` through
  an object that calls what the area returned, because the connections and the engine need it before
  the registration finishes.

### Where the plan stopped (#742)

All the plan's areas and the four old modules (`githubApp.ts`, `rotasSso.ts`, `scim.ts`,
`recuperaSenha.ts`) are in `rotas/`. In `app.ts` stay the registrations this decision leaves there:
the global middlewares (log, per-IP limit, headers, body limit, disk lock), the workspace entry
(`w.use('*')`), the `app.route('/api/w/:ws', w)`, the JSON 404s and the web files. The
`rota-fora-da-pasta` rule stopped counting these (see "The lock") and its ratchet became empty.
`app.ts` was over 800 lines because of the dependency assembly inside `criaApp` (engine, AI accounts,
email and push notices, Telegram, machines, voice, GitHub watch, team machine); that assembly moved to
`montagem/` in #744 (section below), and it left `arquivo-grande`.

Two details of these registrations: HSTS only goes in the response when `PUBLIC_URL` is https (on an
http address it would lock the browser into an https that does not exist); and the SPA fallback
(everything that is not a file gets `index.html`) uses the same root with the path rewritten, because
an absolute path passed in `path` becomes relative and gives 404.

### The dependency assembly in `montagem/` (#744)

`criaApp` only composes. What it assembled inside moved to `apps/server/src/montagem/`, one file per
part, each with a `cria...` function that receives what it uses:

- `contasIa.ts`: the in-memory keys (`criaChaves`) and the choice of AI account for each engine call.
  Each account's key stays only in memory, so the engine chooses on the spot. A removed or paused
  account does not count; with all paused, the old path applies (vault key or the machine's login).
  A login account (Claude Code, Codex without a key) has no key: its folder applies. The provider's
  raw text goes only to the server log, trimmed, because it is what explains an "access refused".
  Before marking a login Claude account as refused, `claude` itself checks whether the login really
  dropped; if it says it is signed in, it was a momentary failure. The address of the first active
  local account beats the old `OLLAMA_URL` secret.
- `motor.ts`: the connections with apps, the engine, the management hooks and a connection's linking.
  MCP over HTTP does not reach the internal network (#527): only what the server owner allowed and,
  with the server only on this machine, localhost itself; broto's own port stays out (#702). An
  OpenAI-compatible account checks the resolved IP on every call and every redirect. The engine is
  born before the email, and its notice goes through the same path (`avisaDoMotor` in `criaApp`).
- `maquinas.ts`: the machine hub and the team machine. Taking over the screen is being able to do
  everything the agent does on it: only whoever decides its requests or manages the machines. Giving
  the screen back with an open help request makes the agent continue. On a VPS, "This server" turns on
  by itself the first time an agent works ("None" in the settings turns that off), and the first
  action waits for the connection so it does not say "off".
- `avisos.ts`: email and push for whoever asked, outside quiet hours (which cross midnight). A file
  that came out of a conversation goes only to whoever is in it (#675); the visibility is the same as
  the routes' and `/eventos`' (#698), and when in doubt it does not send. The phone app receives
  through Expo push, the browser through Web Push; a subscription the service says is dead is deleted.
- `telegram.ts`: what arrives at the bot enters through the app's routes, as the person, with their
  token.
- `voz.ts`: the workspace's voice engine; the local model only reads PCM WAV.
- `github.ts`: the watch and the delivery of GitHub facts to the routines (the key holds the repeat
  between the webhook and the reader) and the GitHub app tools: a single connection per workspace, for
  all agents, like a new connection (writing asks for ok).
- `travaDeDisco.ts`: with the disk almost full, it stops the agents and the processes that write to the
  server's disk before a write fails halfway, and comes back by itself when there is space.
- `uso.ts`: price, the month's spend and the validation of the agents' organization.

The parts call each other through functions passed in the assembly, not through imports between
them; what is born later (the `avisa`, the engine for the machines) enters as a function that is only
called after `criaApp` finishes.

## Consequences

- A new server feature: a file in `rotas/`, `bun run rotas`, and the `app.ts` diff stays empty. Two
  agents with different areas only meet in `indice.ts`, one line each, generated and easy to redo in
  a rebase (`bun run rotas`).
- Comments do not go along when a piece moves to a new file: the name gets better or the why comes to
  this ADR (or to the area's ADR).
- Whoever moves an area moves the code as is, without rewriting the logic: other agents touch
  `app.ts` at the same time, and their rebase is easy when the piece only changed place.

## Plan for the rest of `app.ts`

One area per PR, first the ones with their own prefix and few helpers, then the ones that ask to pull
something out of `criaApp` first:

1. Own prefix and only today's `Contexto`: tasks, routines, deliveries, welcome-back summary,
   invites, Web Push, providers and secrets, usage and audit, team people.
2. Ask for one more helper in the `Contexto` (one commit for the helper, another for the area):
   skills and recordings (the skill schema is also used in approvals), machines (the machine hub and
   the cloud), AI accounts and Claude logins (the in-memory keys), connections with apps (`apps`),
   voice and meetings (the voice engine and the calendar), team (sectors and roles).
3. Those with a clock or that return something to `main.ts` (scheduled messages, polls, meetings
   starting, SSO domains, GitHub): the area now also exports the background task, and the registry
   returns the tasks for `criaApp` to pass on.
4. Last, the core that depends on everything: conversations and messages, runs and approvals,
   agents, inbox and home, real time (`/eventos`).
5. The old route modules (`githubApp.ts`, `rotasSso.ts`, `scim.ts`, `recuperaSenha.ts`) become
   areas with the same signature.

In the end, `criaApp` assembles the dependencies, the global middlewares and the `Contexto`, and
calls `registraRotas`.

## The demo server by area (#744)

The demo server (`apps/web/src/demo/servidor.ts`) answers in the browser like the real server. Its
workspace routes `switch` moved to one file per area in `apps/web/src/demo/rotas/<area>.ts`, with the
names of the areas of `apps/server/src/rotas` where there is a matching one (some cases stay together
in one area, such as sectors and roles in `equipe` and the calendar in `reunioes`). Each file exports
`rotas(p)`, with a `switch` of only its cases, and returns `undefined` for what is not its own;
`bun run rotas` also generates `demo/rotas/indice.ts`, checked in the same test. The state that only
one area uses (the SCIM token, the SSO secret, the preferences) went along to its file.

The why of the comments that left: the demo does not go out to the network (fixed example project and
repository, the VPS "comes up" in seconds, the scheduled ones stay in memory and are not sent); it
has no AI or inbox (the request stands in for the event, and the meeting answers come from the
example notes); it repeats the server rules without SQL (the no-choice answers of ADR 0086, the
memory curation without a model); the calendar already comes on with today's date and the daily's
notice shows once.

The rest of the demo's `servidor.ts` left right after, by responsibility: `estado.ts` (the in-memory
data and the constants), `gestao.ts` (the right hand's in-memory management, the same as the
engine's, with before and after in the history), `criadores.ts` (the functions that create agents,
conversations, messages, tasks and the rest, and the fake `EventSource` that delivers the notices),
`execucao.ts` (the agents working, with the same autonomy policy and the same life of requests
between agents as the engine), `planeja.ts` (what each agent answers) and `semente/` (the example
data in five parts: team, knowledge, conversations, product and work). The `semeia` of `servidor.ts`
only calls the parts in order, and each part receives what the previous ones created and returns what
the next ones use. In `servidor.ts` stayed the `logado` (which only the `trata` changes), the example
meeting, the scheduler and the `trata`. In the demo any 6-digit code works, but without a code it asks
like the server (#597); the apps' tools are examples, because there is no MCP server, and only the
definition with a fingerprint counts as a read, as on a real server.
