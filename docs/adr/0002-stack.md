# 0002. Stack: Bun, Hono, React, Postgres

- Status: accepted
- Date: 2026-12-09

## Decision

| Topic | Choice |
|---|---|
| Runtime and packages | Bun, with workspaces (`apps/*`, `packages/*`) |
| API | Hono; real time with Bun's native WebSocket |
| Front end | Vite + React (like the team chat and Construct references) |
| Database | Local SQLite (see 0004); Postgres as a future adapter |
| Queues | outbox in Postgres itself, no Redis at first |
| Lint and format | Biome |
| Tests | `bun test`, with no network and no external database |

## Consequences

A single process for self-hosting (the server serves the API and the front end). Redis, dedicated search and the like come in as adapters, only when scale demands it.
