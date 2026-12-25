<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/marca/broto-chat-escuro.svg">
    <img src="docs/marca/broto-chat-claro.svg" alt="broto.chat" width="420">
  </picture>
</h1>

[![ci](https://github.com/broto-chat/broto.chat/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/broto-chat/broto.chat/actions/workflows/ci.yml)
[![codeql](https://github.com/broto-chat/broto.chat/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/broto-chat/broto.chat/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/broto-chat/broto.chat/badge)](https://scorecard.dev/viewer/?uri=github.com/broto-chat/broto.chat)

Where your agents sprout. An AI agent manager that runs on your machine, with the **Broto**
as a companion that shows, without text, what each agent is doing.

- **Bring your team:** drop the file exported from another agent manager and the agents arrive
  with instructions, skills, channels, routines and memories, after a preview. The team here
  also leaves as an open file ([format](docs/formato-do-time.md)).
- **Agents as colleagues:** direct chat with each one, channels with several people and agents,
  @mention to call, threads.
- **Real work:** each agent has its own computer, with screen, mouse, keyboard and
  browser: it reads and writes files, runs commands, browses sites, creates tasks, calls other
  agents and delivers documents. You watch its screen live and take over whenever you want.
- **Vault:** logins and keys that agents use without seeing them; the password is typed on the
  screen and the key reaches the terminal masked.
- **You are in control:** risky actions stop and ask for approval; access is by tool group;
  every action is audited.
- **On its own at the right time:** routines with cron and scheduled follow-ups ("remind me at 6 pm").
- **Any brain:** Anthropic, OpenAI or compatible, Ollama (no cloud), local Claude Code,
  or demo mode, which works without any key. Each agent can have a backup brain,
  which kicks in when the main one fails.
- **Memory and skills:** each agent keeps what you ask it to remember (and you edit or
  delete it); skills are saved steps that anyone calls with `/name` or uses in a routine.
- **Team wiki:** pages that people and agents read and write; agents check them before
  asking and document when you ask.
- **Inbox:** approvals, reviews, @mentions, deliveries and failures in one place, with
  approval right there.
- **Living Broto:** each agent has a color and personality; the Brotos react to what happens and to you.
- **Main agent:** answers on Home and summarizes what the team did ("what is new?").
- **Triggers:** routines run at a set time or when someone calls their address (webhook).
- **Apps:** more than 40 in the store (GitHub, Slack, Notion, Linear, Jira and Confluence, Datadog, Sentry,
  Stripe, HubSpot and others) and any MCP server, on the internet or on your computer. The
  app's tools become tools of the agents you choose; anything that changes something in the app asks
  for your ok. Several accounts of the same app, each with its own name; reconnect without losing who uses it;
  extra headers and your own OAuth app in advanced settings. In Settings › Apps.
- **Notch:** on the Mac (and in an island at the top of the screen on Windows), the main agent's Broto shows
  what needs you, its notices and a quick chat, without opening the app. It opens with the mouse resting
  on it and follows the open workspace; turn it on, off and pick the screens in Settings › This
  computer.
- **On your phone:** native app (iOS and Android) with chats, inbox, approvals, agents and
  tasks; pair with a QR in Settings › Your account › Pair phone ([app-celular.md](docs/app-celular.md)).
- **Library, Store and cost:** delivered files with pinned ones on top, ready-made agents and skills,
  and usage with estimated cost per agent and per day.

## Agents that ship work you can trust

broto.chat does not rely on the model getting it right. The work goes through the checks a senior
team would demand, every time:

- **Each agent works in its own copy** of the repository, so many agents share one codebase without
  conflicts.
- **A project contract** (`broto.json`) with rules and gates (lint, typecheck, tests) runs before an
  agent says it is done and before every pull request; the agent fixes the cause instead of working
  around it.
- **Your project gets one too:** the first time an agent works in a repository without a
  contract, it opens a separate pull request with one, with gates taken from the project's own
  passing scripts and rule packs for its stack. Closing that pull request is a clear no.
- **Never worse than yesterday:** a ratchet lets old cases only go down, so a project adopts a rule
  without breaking and no new case gets in.
- **A fix becomes a rule:** when you correct an agent for good, it turns the correction into a rule
  of the contract, and no agent repeats the mistake.
- **A second agent checks the work** before it merges, rerunning the gates and reading the diff
  without trusting the description.
- **Prompts tested like code:** changes to how agents are instructed go through a blind evaluation
  that reads what the agent did, not what it said.

broto.chat itself is built this way. Details and proof in [docs/selling-points.md](docs/selling-points.md).

## Why trust it

- **Tested on every pull request:** CI runs the tests, typecheck and lint, audits the
  dependencies, checks licenses and package boundaries, scans for secrets and tests the database
  migrations in both directions. CodeQL analyzes the code every week.
- **Open decisions:** every architecture choice has a public ADR, with context and the why,
  in [docs/adr](docs/adr/README.md). None is deleted; when one changes, another replaces it.
- **Verifiable releases:** every version comes from a `v*` tag, with `SHA256SUMS` (the app and the
  installer refuse what does not match) and the dependency list (SBOM). Only the latest version gets
  fixes. How to check: [docs/verificar-lancamento.md](docs/verificar-lancamento.md).
- **Secrets out of the model:** passwords and keys stay encrypted in the vault and never go through the
  chat or the model ([ADR 0011](docs/adr/0011-segredo-na-conversa-navegador-nuvem-e-cli.md)).
- **Everything leaves a trace:** what is risky stops and asks for your ok, and every action that writes is
  recorded ([ADR 0014](docs/adr/0014-autonomia-em-camadas.md),
  [ADR 0021](docs/adr/0021-efeitos-avaliador-curadoria-e-traco.md)).
- **Security flaw:** report it in private, with a reply within 3 business days
  ([SECURITY.md](SECURITY.md)).

## Download the app

On the [releases page](https://github.com/broto-chat/broto.chat/releases/latest), each version
has the installer for each system and, in the notes, the steps:

- **Mac:** `broto.chat-<version>-mac-arm64.dmg` (Apple Silicon) or `-mac-x64.dmg` (Intel). Open and
  drag to Applications.
- **Windows:** `broto.chat-<version>-windows-x64-setup.exe`. Installs without asking for admin, with
  a Start menu shortcut.
- **Linux:** `sudo apt install ./broto.chat-<version>-linux-amd64.deb`.

The app is not yet signed by Apple or Microsoft, so the first launch asks for a
confirmation; after that it opens straight away and updates itself. Details in
[apps/desktop](apps/desktop/README.md#install).

## Run from the code

```bash
bun install
bun run dev          # server on :3000 and front end on :5173; open http://localhost:5173
```

Create the account on the first screen: it comes with the `#geral` channel and the agent **Seiva**. Without a key, Seiva runs
in demo mode; with `ANTHROPIC_API_KEY` in the environment (or an Ollama running) it uses the real
model. Keys can also be registered in **Settings › AI and usage**, encrypted in the
database.

Data lives in `.broto/` (SQLite database, secret and each agent's folder).

### On your computer, a VPS or a server

The `broto` command brings everything up in one step (it is the core of the future desktop app):

```bash
bun run broto verificar      # what this computer has: screen, browser, Docker
bun run broto doctor         # diagnoses: data, server up, /api/health and MCP bridge
bun run broto preparar       # installs the agents' screen and browser (Linux with apt)
bun run broto iniciar        # starts at http://localhost:3000 and opens the browser
bun run broto servico instalar   # starts with the computer (Linux, systemd)
```

On the computer, the app for Mac, Windows and Linux (in `apps/desktop`): the first time it
asks where broto runs (on this computer, on a server of yours or in the cloud) and, in "This
computer", lets the agents use this machine's screen, mouse and keyboard.

On a new VPS (Linux with systemd), it downloads the already compiled server and sets it up as a service:

```bash
curl -fsSL https://raw.githubusercontent.com/broto-chat/broto.chat/main/instalar.sh | sh
# with HTTPS for the team: ... | sh -s -- --dominio broto.suaempresa.com   (or --tailscale)
```

A new version shows up on screen for the server owner, with **Update now**, and goes in by itself in the
early morning if no agent is working. Options, where everything lives, updating from the
terminal and what to do when something fails: [docs/vps.md](docs/vps.md). The old
`scripts/instalar-vps.sh` still works: it calls this one.

With Docker: `docker compose up -d` (data lives in the `dados` volume); to update,
`git pull && docker compose up -d --build`. By hand, a single process:
`bun run --filter '@broto/web' build` and `WEB_DIR=apps/web/dist bun apps/server/src/main.ts`.

### Agent machines

In **Settings › Machines** you choose where the agents work:

- **On this server:** broto.chat brings the machine up by itself, on the same computer or VPS. For each
  agent to have a computer with a desktop (bar, dock, files, terminal and browser),
  run `broto preparar` on Linux: it installs Xtigervnc, the desktop pieces and
  Chrome or Chromium.
- **Docker container:** `docker build -t broto-maquina apps/machine` once; each machine becomes
  an isolated container.
- **Another machine:** run the command that appears when you add it
  (`curl -fsSL URL/api/machine/install.sh | sh -s -- --token T`) on a laptop, the company
  server or another VPS; `--tela` installs the desktop and `--servico` keeps it on. The machine
  calls the server, so no port needs to be opened. `bun run broto conectar` does the
  same from the code.
- **In the cloud:** broto.chat creates a VPS in your DigitalOcean or Hetzner account (the API
  key stays in the vault) and it installs and starts itself. Needs a public `PUBLIC_URL`.

Then, in the agent panel › Computer, pick the machine. There you watch the screen, take over and
hand back. If the server is behind a proxy, `ENDERECO_INTERNO` says how the local machine
reaches it.

A single-file demo, no server: `bun run --filter '@broto/web' demo` generates
`apps/web/dist-demo/demo.html`, with the API in memory and agents that follow scripts.

## Develop

```bash
bun test             # tests, no network and no external database
bun run typecheck
bun run lint
```

## Structure

```text
apps/
  server/     API (Hono), sessions, SSE, machine bridge and, in production, the built front end
  machine/    the agent machine program: terminal, screen, mouse, keyboard and browser
  broto/      the broto command: start, check, prepare, connect and service
  web/        the browser app (Vite + React)
  desktop/    the Mac, Windows and Linux app (Electron), the notch and the installers
  mobile/     the phone app (Expo)
packages/
  config/     environment variables, in a single schema
  db/         SQLite: migrations and repositories
  motor/      runs, providers, tools, approvals and routines
  tipos/      types shared between server and front end
  tokens/     brand colors, fonts and radii
  mascote/    copy of the Broto engine, from broto-chat-mascot (web and phone)
docs/
  produto.md  principles, colors by role, structure and screens
  adr/        one architecture decision per file
  marca/      the logo with the name, for light and dark backgrounds
  pesquisa/   references (competitors)
scripts/
  verificar.ts     the project contract (rules and ratchet)
  instalar-vps.sh  old shortcut to the root instalar.sh
```

The Broto and its animation engine live in [broto-chat-mascot](https://github.com/enrick-dev/broto-chat-mascot); here it comes in as the `<broto-pet>` Web Component and as the copy of the engine in `packages/mascot` (ADR 0116).

## Documents

- **Use and install:** [Questions before you try it](docs/faq.md) · [Desktop app](apps/desktop/README.md) · [Phone app](docs/app-celular.md) · [VPS](docs/vps.md) · [Docker on a VPS](docs/docker-vps.md) · [Backup on the VPS](docs/copia-na-vps.md) · [Server configuration](docs/configuracao.md) · [Server limits](docs/limites-do-servidor.md) · [Team format](docs/formato-do-time.md)
- **Product:** [Product and design](docs/produto.md) · [Brand, mascot and writing](docs/marca-e-escrita.md) · [Selling points](docs/selling-points.md) · [Decisions (ADRs)](docs/adr/README.md) · [Research and competitors](docs/pesquisa/concorrentes.md)
- **Develop and operate:** [How to test](docs/como-testar.md) · [Database migrations](docs/migracoes.md) · [Observability](docs/observabilidade.md) · [Logs and secrets](docs/revisao-logs-e-segredos.md) · [Release a version](docs/lancar-versao.md) · [Verify a release](docs/verificar-lancamento.md) · [App rebuild](docs/rebuild-do-app.md)

## Not there yet

The broto.chat cloud (the option is already in the app, but has not opened yet), machines in
broto.chat's own cloud (today the VPS is created in your account), Apple and Microsoft signing of the app,
Gmail and Google Drive in the catalog (you can connect an MCP server for them by its address), the phone
app in the stores (today it runs through Expo), the Windows installer for ARM and the Postgres adapter
for several servers.

Email invitations need a mail server (`SMTP_URL`); without it, the invitation becomes a
link to copy. Similarity search in memory exists, but is off by default and needs an Ollama
(`MEMORIA_EMBEDDINGS`). All variables: [docs/configuracao.md](docs/configuracao.md).

To sign in with OAuth in apps, `PUBLIC_URL` must be the address your browser uses
(the default is `http://localhost:3000`).

## Contribute

How to open an issue and pull request, run and test: [CONTRIBUTING.md](CONTRIBUTING.md). Conduct: [Code of Conduct](CODE_OF_CONDUCT.md). Security flaws go in private: [SECURITY.md](SECURITY.md).

## License

AGPL-3.0. Outside contributions come in through the agreement in [CLA.md](CLA.md). The name and the mascot are trademarks of broto.chat (see [NOTICE](NOTICE)).
