# 0004. Local first: SQLite instead of Postgres

- Status: accepted (replaces the "Database" row of 0002)
- Date: 2026-12-09

## Context

broto.chat runs first on the user's own machine, like the Local Manager: one process, one data
folder, no Docker or external service. One of the references requires Postgres with pgvector, which
makes the first use heavy.

## Decision

- Database: **SQLite** through `bun:sqlite`, in a file at `DATA_DIR/broto.db`, with WAL on.
- Migrations in plain SQL, numbered, applied on startup (`packages/db`).
- Each agent has its own folder at `DATA_DIR/agentes/<id>`: it is its "computer".
- Run queue in the `execucoes` table itself (no Redis), resuming after an approval.
- Real time over SSE (`/api/eventos`), simpler than WebSocket behind proxies.
- Postgres stays as a future adapter for large teams; `docker-compose.yml` remains for that.

## Consequences

First use is `bun install && bun run dev`. Only one process writes to the database; for several
servers, the Postgres adapter comes in.
