# 0157. Folder structure as context: the folder says what the file can import, and the name says its contract

- Status: accepted
- Date: 2026-12-17
- Related: 0087 (project contract), 0159 (code shape for agents), 0164 (effects only in
  hooks), 0165 (server routes by folder)

## Context

The agent sees only the files it opened and copies the nearest neighbor. If the folder does not say what a
file can do, the neighbor decides: a generic `ui/` piece that imports the `store` becomes the model
for the next piece, and the types `index.ts`, with 2,441 lines, becomes the place where every new type lands.
Folder structure is a form of context, and it is only worth it if the machine checks it.

Today the machine checks the boundary between packages (`scripts/fronteiras.ts`, the AGENTS.md table) and,
since ADR 0159, one case inside an app: the desktop app preload, matched by the name
`preload*.ts`. Inside each app, the folders had no rule at all. The reference model
we follow separates the screen process into functions, client and primitives, the main process into folders
by responsibility, and the two only share types. The file name also carries a contract: a
suffix says "this runs every frame".

## Decision

### 1. Target structure

**`apps/web/src`** (not moved in this PR; see the migration order)

| Folder | What lives there | Does not import |
| --- | --- | --- |
| `funcoes/<funcao>/` | one folder per function in `docs/mapa-de-funcoes.json`, with the screen and what only it uses | another function |
| `cliente/` | api, store, route, events: the only writer of durable state | functions, primitives, hooks |
| `primitivas/` | the generic screen piece (today's `ui/` without app data); receives everything by props | client, functions |
| `ganchos/` | the only place with `useEffect` (ADR 0164) | functions, primitives |

A function imports client, primitives and hooks. What two functions use moves up to one of these three
folders; a function never imports another.

**`apps/desktop/src`** (moved in this PR)

| Folder | What lives there |
| --- | --- |
| `principal/inicio/` | `main.ts`: startup, windows, tray, welcome and the wiring of everything |
| `principal/config/` | what the app stores about this computer and the servers already used |
| `principal/servidor/` | the local server, its secret, the proxy, the database copies and reach (Tailscale) |
| `principal/computador/` | the computer for the agents: permissions, machines, keep awake |
| `principal/atualizacao/` | app update, SHA-256 check and the refused versions |
| `principal/seguranca/` | minisign signature, Mac app signature and the folders the page can open |
| `principal/notch/` | the notch bridge, the helper outside the Mac, the events, the meetings in the notch and their system sound (the `broto-som` helper) |
| `preload/` | `app.ts`, `inicio.ts`, `notch.ts`: the page bridges |

The main process and the preload only talk through IPC and only share types, from `@broto/tipos`. The
`principal/` folders can import each other: `inicio/main.ts` wires them all.

**`packages/tipos/src`**: one file per domain. `index.ts` only re-exports and gets no new
code. A domain file imports the other domain's file, never `index.ts`.

**`packages/mascote`**: code that runs every frame has the suffix `.quente.ts` (item 4).

### 2. Boundary between folders, with a ratchet

`scripts/fronteiras.ts` gains `REGRAS_DE_PASTA`: each rule has `id`, the source folder (`de`), what
it does not import (`naoImporta`, a folder ending in `/` or a file without extension) and the message on
how to fix it. `*` in a segment means "any one folder", and the file's own folder never counts
as "another": that is how `funcoes/*/` does not import `funcoes/*/`, but imports itself. Only a
relative import counts (a package import is the usual table), and tests are left out.

We chose a list of what **cannot** be done, not of what can: that way the rule holds for folders that do not yet
exist, and the web migration falls into them without changing the script.

| Rule | Ratchet today |
| --- | --- |
| `funcao-nao-importa-funcao` | empty (the folder does not exist yet) |
| `primitiva-nao-importa-cliente-nem-funcao` | empty (same) |
| `cliente-nao-importa-tela` | empty (same) |
| `gancho-nao-importa-tela` | empty |
| `ui-nao-importa-telas` | 4 imports in 3 files |
| `ui-nao-importa-cliente` (`ui/` does not import `api`, `store`, `rota`) | 40 imports in 22 files |
| `principal-nao-importa-preload` | empty |
| `dominio-nao-importa-index` | 11 imports in 11 files (were 18 in 16) |

The two `ui/` rules freeze what will weigh on the migration: each piece that today fetches data will have to
receive it by props before going to `primitivas/`.

**The ratchet lives in its own file, `broto.fronteiras.json`**, in the same format as
`broto.catraca.json` (rule, file, number). It does not go in `broto.catraca.json` because
`verificar` compares that file with the rules in `broto.json`: an extra key counts as
"ratchet above the code" and `--descer` would erase it. The script compares with `comparaCatraca` from the
contract, fails if it got worse or if the ratchet is above the code, and accepts `--descer` and
`--adotar <id>`, like `verificar`. The gates do not change: `bun scripts/fronteiras.ts` is already one of them.

The preload boundary (ADR 0159) now matches by folder, `apps/desktop/src/preload/*.ts`, and no
longer by name. `apps/desktop/scripts/entradas.ts` lists the packaging entries (the source and the generated
`.cjs`), and a test checks that each entry exists, that every file in `preload/` is an
entry and that `main.ts` loads each preload by the generated name.

### 3. Rename and ratchet

The ratchet is per path. A moved file leaves the old ratchet (which stays above the code) and enters
the new one from zero. We decided:

- **Comments do not travel.** A moved file is new code for `sem-comentario`: the comments go out
  in the same commit, and the why that was worth keeping is at the end of this ADR. To check that nothing else
  changed, the JS generated by each moved file, without comments and without the import lines, is equal to
  the previous one.
- **The rest of the ratchet follows the file.** For the rules that require changing logic (`env-so-no-config`,
  `arquivo-grande`, `timer-zero`), the entry changes key to the new path with the same number, and
  `--descer` fixes what fell. `main.ts` went from 1,247 to 1,173 lines in the ratchet.
- **A type taken out of `index.ts` is also new code**: it goes into the domain file without comments.

### 4. A suffix that carries a contract: `.quente.ts`

A `.quente.ts` (or `.quente.tsx`) file runs every frame. The `alocacao-no-quadro` rule in
`broto.json` blocks obvious allocation on indented lines, that is, inside a function: `new` with a
capital letter, spread, `.map(`, `.filter(`, `.slice(`, `.split(`, `.join(`, `Object.keys` and relatives,
an object or list literal after `=`, `return`, `=>` or as an argument. A line without indentation is left
out: the table or the `new Map()` at the top of the module is born once, and that is where (or in the caller) the
buffer should be born. The rule's examples prove both sides in the same `git grep -E`. What it does not
catch: a closure created in the loop, a string built with a template and an allocation hidden in a called function.

Checked in the code: in the mascot, what runs every frame is `Pet.amostra` (the mobile app calls it
every `requestAnimationFrame`) and the engine it calls. Our part went to
`packages/mascote/src/quadro.quente.ts` (`amostraDoMotor`), with no allocation. The rest of `pet.ts` runs
on touch, configuration and reaction, and stays without the suffix. The engine in `packages/mascote/src/motor/` is the
byte-for-byte copy from the mascot repository (`scripts/traz-mascote.ts` and `confere-mascote.ts`
compare name and content, and the files import each other by name), so it is not renamed here. It
allocates every frame: the rule would find 31 cases in `motor.ts`, 97 in `reacoes.ts`. The fix is there: when the
mascot adopts the suffix, `traz-mascote` brings the new names without changing anything here.

We did not create another suffix: only a suffix that a rule checks gets in. `.test.ts` is already the other.

### 5. Types by domain: the index re-exports, the domains do not go through it

Out of `index.ts`, one domain per commit: `id.ts` (`Id`), `apps.ts` (app catalog and
connections), `aparencia.ts` (colors, hats, expressions and Broto draw), `atualizacaoServidor.ts`,
`arquivos.ts` (attachments and file reading), `provedores.ts` (AI providers and prices) and
`ferramentas.ts` (access and tool groups). `index.ts` went from 2,441 to 1,237 lines, and the
`arquivo-grande` ratchet went down with it.

The 236 imports of `@broto/tipos` outside the package stay the same: `index.ts` re-exports each
domain with `export *`, as it already did with the 28 that existed. This is not a compatibility layer:
`index.ts` holds no domain definition, it is the package door. The old path that gets deleted is the definition
inside `index.ts`. Inside the package, the callers migrate in the same commit
(the domains import the new file, and the `dominio-nao-importa-index` rule goes down), and the scripts that
read `packages/tipos/src/index` directly now read the domain file. Switching the consumers to
subpaths (`@broto/tipos/apps`) would touch hundreds of web files, which other work is
changing right now; it is left for when it is worth it on its own.

Type adjustments without behavior change: the workspace's own price got a name
(`PrecosDoWorkspace`), and `acessoEfetivo` receives `{ id, acessos }` instead of `Pick<Agente, ...>`,
so the domain does not depend on `index.ts`.

### 6. Migration order

1. This PR: the ADR, the folder rules in force now (with a ratchet for `ui/` and the types), the desktop
   app moved, the most used type domains and `.quente.ts` in the mascot.
2. After the hooks PR (ADR 0164): the web goes to `funcoes/`, `cliente/`, `primitivas/`, one
   function per PR, with `git mv` and imports adjusted. A `ui/` piece that fetches data receives it by
   props before becoming a primitive; what belongs to a single function goes to its folder. The ratchet of
   the `ui/` rules goes away when the folder ends.
3. The rest of the types `index.ts`, one domain per PR: workspace and person, agent and conversation,
   execution, task, memory and skill, machine and vault, AI accounts, events and notices, Telegram
   and watchers.
4. The Broto loop in the mobile app (`apps/mobile/src/ui/Broto.tsx`) and on the web becomes `.quente.ts`
   when each app is touched.

## Consequences

- An agent that opens `primitivas/Botao.tsx` sees from the folder that it does not fetch data, and the boundary fails if
  it tries. The same for a function that imports another.
- Cleaned an old folder import? `bun scripts/fronteiras.ts --descer` and `broto.fronteiras.json`
  in the same PR. Branches that touch `ui/` or the types may need this after the merge.
- Moving a file has a cost: the comments go out and the ratchet changes key. It is on purpose: moving is the
  time to leave the file in the new format.
- The desktop app moved as a whole: open branches that touch `apps/desktop/src`
  will have the rename conflict (git finds the new file by content, but the comments went out).

## The why that was in the comments (desktop app and types)

What the name and the tests do not say, and that is not in another ADR:

- **Preloads.** The page does not get Node: only what each bridge exposes, and every request goes through the
  main process, which checks what arrives. The notch bridge outside the Mac has no session or network.
- **Update.** It unpacks next to the app, on the same disk, so the swap is instant and does not
  fail midway. On Windows the open program holds the folder: a script waits for the app to close and swaps.
  Two launches without confirming go back to the previous version, and the version that failed stays refused so
  the early-morning check does not download it again (#686); a newer one continues normally. It checks every 6 hours and only
  installs between 4h and 5h, with automatic on and nobody working. Installed from the .deb, in
  `/opt`, the app does not swap its own folder.
- **Configuration.** The JSON is written to a file next to it and swapped: a power cut does not leave the
  file half written. Machine tokens are encrypted by the system.
- **Local server.** It listens only on 127.0.0.1. An app opened from Finder or the Windows menu gets a
  minimal PATH, so the server gets the PATH of the person's terminal (Claude Code, git, Ollama). The
  master secret stays in the system vault on a signed app; on an ad-hoc app, in a 0600 file in the data
  folder, because Keychain asks for approval on every rebuild and `safeStorage` blocks startup (#878).
  With Tailscale, the proxy speaks from 127.0.0.1: without `TRUST_PROXY` the attempt limit
  would block everyone's login; on the other reaches, a proxy is not trusted. "Sign in to this
  computer" only applies with the server on loopback and without a proxy. Database copies use `VACUUM INTO`
  on the server, consistent with agents working, and restoring keeps the previous database as a copy.
- **Security.** The broto.chat Team ID stays in the code, not in configuration, so nobody changes it
  without review. The folder the page asks to open must match exactly one on the list, after
  resolving `../` and links: a compromised page does not open another file.
- **Window and page.** The meetings' system sound arrives through `getDisplayMedia`, which Chromium
  requests as `display-capture`; Chromium requires a video along with it, which the page discards.
- **Notch.** The helper does not receive session, secret, environment nor the arguments of a request (that is
  where a path, a command or a value may be). High risk, an action that cannot be undone, vault and
  terminal only open the app. A request without a version is not decided in the notch: the server would give 409 and the notch
  would reload the same request in a loop. Text written in the notch never goes to a log. SSE is considered
  dead with no data for 70 s (the server pings every 25 s), and a Mac that wakes up redoes the
  connection right away. The right arm speaks at most once in a while: 50 agents do not become 50
  notices.
- **Prices** (`provedores.ts`). The table is the price per million tokens (input, output) from the pricing pages
  of Dec/2026, with Haiku in the up-to-100-thousand-token tier; a model without a price shows only in
  tokens, and the spending limit estimates by the most expensive in the table. `VERSAO_PRECOS` changes with the table.
- **Broto colors** (`aparencia.ts`). The ids and order are those of the mascot repository; nothing is
  added or renamed here without changing there (`bun run confere:mascote` flags it).

## The rest of the types `index.ts` (#744)

The types `index.ts` now only re-exports. The domains that still lived in it went, in a single PR,
to `workspace.ts` (person, invite, session, preferences, workspace, settings and SSO), `agente.ts`,
`conversa.ts` (conversation, participant, parts, message, reaction, scheduled and the poll count),
`execucao.ts` (execution, input event, delegation, risk and approval), `tarefa.ts` (task,
plan, proof, effect, routine and delivery), `memoria.ts` (memory, skill, wiki page and the ready-made
skills), `maquina.ts` (the machine and screen use, together with what was already there),
`cofre.ts`, `contasIa.ts` (AI account and integration), `eventos.ts` (initiator, event and notice),
`telegram.ts` and `vigias.ts`. The domains that imported `index.ts` now import the domain
file, and the `dominio-nao-importa-index` ratchet became empty.

The why of the comments that went out:

- Only types and pure constants: nothing in the types imports Bun, Node or the DOM.
- The version of an approval request is computed by the server over what will run and what the person sees; the
  decision carries id and version, and an old version is ignored (#533). An action that cannot be undone (delete, money,
  send) is decided only by the server and asks to "hold for approval".
- Execution and approval request of another person's conversation come out empty for whoever does not participate (only
  id, state and agent), and the request also for whoever does not decide (#662).
- An inbox event with a key does not enter twice, and several in a row become one execution.
  A delegation stores the agents on the path to block cycles.
- The effect of a tool that writes is noted before running and closed after: on a resume, what
  was already done is not repeated, and what fell midway is left uncertain.
- `leEstados` reads the line without a regex with nested repetition: the line comes from the agent and may be long.
- A routine's webhook secret comes only once; the database keeps the hash.
- The initiator of a trail action (#317) is filled in only by the server; `nao_registrado` are the events
  from before the column, and what is not known is never claimed.
- The value of a vault item never leaves the server for the screen; an AI account credential
  appears only by its last 4 characters, and an integration token only once.
- Screen use carries the title only for whoever participates in the conversation, and the time comes from the server.

## The API client by area (#744)

The `api` object in `apps/web/src/cliente/api.ts` now joins four parts of
`cliente/pedidos/`: `conta.ts` (server, account, people, SSO, import and export),
`conversas.ts` (panel, agents, conversations, messages, voice and meetings), `trabalho.ts` (executions,
approvals, tasks, routines, deliveries, AI accounts and integrations) and `administracao.ts`
(providers, usage, audit, memory, skills, machines, vault, inbox, wiki, connections and team).
The screens keep calling `api.metodo(...)`, and the response types stay in `api.ts`. A new
request goes in its area's part.
