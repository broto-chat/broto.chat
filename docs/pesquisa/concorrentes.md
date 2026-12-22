# Competitors: how they are built

Analysis of three projects that manage AI agents, read directly from each repository's history in December 2026. It serves as a reference for broto.chat's decisions; we did not copy code from any of them.

## Summary

| | Team chat | Local Manager | Construct Computer |
|---|---|---|---|
| Product | team chat (Slack style) where agents are members | desktop app with a team of local agents | an "AI employee" with its own computer in the cloud |
| Where it runs | own server (self-host) or their cloud | on the person's computer (Electron) | their cloud; desktop in the browser |
| License | AGPL-3.0 + CLA + attribution term | PolyForm Noncommercial (visible code, no commercial use) | only the front end is open; closed backend |
| Language | TypeScript | TypeScript | TypeScript (+ Swift in the notch app) |
| Runtime | Bun | Bun + Electron | Bun (landing), Vite (front end) |
| Front end | React + TanStack Router/Query + Radix | SolidJS | React 19 + Zustand + Tailwind 4 |
| API | Hono + zod-openapi, Bun's native WebSocket | Electron IPC + Cloudflare Workers (accounts) | closed |
| Database | Postgres + pgvector, Drizzle; PGlite in tests | local SQLite; D1 (Cloudflare) for accounts | closed |
| Queues | outbox in Postgres, no Redis | local FIFO queues in SQLite | closed |
| Agents | own engine; swappable "brains" (model, Claude Code, Codex) | uses ready-made CLIs: Codex App Server, Claude Code, Grok, ACP | closed; integrations via Composio and MCP |
| Apps | web, desktop (Tauri), mobile (Expo) | desktop (Electron), mobile (Expo), Chrome extension | web, Telegram mini app, notch on macOS |
| Mascot | own JS engine, pixel style | bloub (fork of the Grok avatar) | PNG image + GIFs ("Clippy") |

## Team chat

**Beginning.** First commit on 2026-10-14: "backend slice, design system and planning". It already came with 159 files: backend on Bun + Hono + Drizzle, design system, screen prototypes and 11 ADRs. All written with Claude. The project was called "Colmeia" and reused the stack of another project by the author (Tierbird). The same day came the backend "phases": budget, router, tool gateway and approvals, MCP connectors, search and memory.

**Today.** About 14 thousand commits and 293 ADRs. Bun monorepo:

```text
apps/      server · web · desktop (Tauri) · mobile (Expo)
packages/  adapters · analytics · client · config · db · engine · i18n · live · modules · providers · setup · tokens · ui
deploy/    coolify · backup · speech
docs/      adr/ (one decision per file) · design/
```

**Ideas worth taking:**

- **One decision per file (ADR).** Each architecture choice is recorded, numbered and never deleted.
- **A single server, two editions.** The same code runs on self-host and in the cloud; what changes are adapters (search, pub/sub, keys) switched by environment variable.
- **Postgres does everything at first:** data, vectors (pgvector), queue (outbox) and real time (LISTEN/NOTIFY). Redis only when it needs to scale.
- **Multi-organization from day 1:** every table has `org_id`, and a test guarantees it.
- **Every model call goes through a gateway** that checks the budget before and records cost after, per agent and per organization.
- **Sensitive actions become an approval request** in the chat itself.
- **Tests with no network and no external database** (in-memory PGlite and a fake model provider).
- A `docker compose` with Postgres and the app; one-command install.

## Local Manager

**Beginning.** First commit on 2026-08-12: "Implement Grok Bot UI shell". It was a copy of xAI's Grok Bot interface, called "Infeld Bot", in Electron + SolidJS + Bun, running the agents through `codex app-server`. It became "Local Manager" the same day. The avatar came from outside: first Blobatar, then bloub.

**Today.** About 7,200 commits. The desktop app sits at the root (`src/main`, `src/backend`, `src/preload`, `src/renderer`), and there are auxiliary apps (accounts API and workers on Cloudflare, mobile, Chrome extension, integrations with Slack, Discord and Telegram).

**Ideas worth taking:**

- **Do not reinvent the agent.** Instead of its own engine, it runs the CLIs the person already pays for (Codex, Claude Code, Grok…) and standardizes everything through ACP. It ships fast and inherits the quality of the best agents.
- **Dependency boundaries locked in lint:** the interface does not import the backend, and the contracts (`packages/contracts`) depend on nothing.
- **Typed contracts between processes**, validated on entry.

## Construct Computer

**Beginning.** The landing is from 2026-03-01 (video, animations, waitlist). The front end (`web-desktop`) appeared on 2026-04-07 already with 57 thousand lines in a single commit, coming from an earlier repository that is now private.

**Today.** Only the interface is open: a "desktop" in the browser with windows, dock, terminal, files, email and calendar. The backend, the agent runtime and the infrastructure are closed; the integrations come from Composio, and third-party apps come in through an MCP SDK and an open registry.

**Ideas worth taking:**

- **The agent with a computer** is the easiest image to understand for someone who is not technical.
- **Integrations and apps through MCP**, with an open registry of apps.
- **An always-visible companion** (Clippy) that shows the agent's state, which the Broto does better, with animated states.

## What broto.chat takes from each

| From | We take |
|---|---|
| Team chat | Bun monorepo; Hono + zod-openapi; Postgres + pgvector + Drizzle; outbox in Postgres; ADRs; multi-org; model and tool gateway with budget and approvals; AGPL + CLA; Docker compose |
| Local Manager | agents as CLIs the person already uses (Codex, Claude Code) alongside API models; typed contracts and boundaries checked in lint |
| Construct | the agent with its own computer; apps and integrations through MCP; an always-visible companion (the Broto) |
| Ours | the Broto and its engine; warm brand (gold); interface English first |
