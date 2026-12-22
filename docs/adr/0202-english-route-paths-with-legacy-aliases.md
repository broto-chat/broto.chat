# 0202. English route paths, with the Portuguese paths kept as deprecated aliases

- Status: accepted
- Date: 2026-12-22
- Related: 0165 (server routes by folder), 0199 (English as the project language)

## Context

ADR 0199 moves the whole project to English. The HTTP paths were the next public surface: about 250
of them had Portuguese segments (`/api/w/:ws/agentes`, `/api/conta/entrar`, `/api/gatilho/:token`).
Old mobile builds, installed machines, `broto` CLIs, saved webhook URLs, MCP configs and scripts
call those paths, so they cannot stop answering overnight.

## Decision

1. **English is canonical.** The server registers only the English paths. Only path segments change:
   parameter names (`:id`, `:agente`) and JSON fields stay as they are; fields follow later with
   dual reading.
2. **One central table.** `packages/tipos/src/rotasRenomeadas.ts` lists every `[new, old]` pair
   (`ROTAS_RENOMEADAS`, workspace routes under `/api/w/:ws`). It is the versioned name map for the
   next layers. It lives in `@broto/tipos` instead of the server because the browser demo also
   needs it, to translate the new paths back to the segment names its handlers still switch on.
3. **Aliases by rewrite.** `apps/server/src/http/aliases.ts` is the first middleware of the app: a
   request whose path matches an old pattern is dispatched again, internally, on the new path. The
   handler, authentication, rate limits and disk lock are the very ones of the new route. The answer
   carries `Deprecation: true` and `Link: <new path>; rel="successor-version"`. The WebSocket
   upgrades (`/api/machine/channel`, `/api/machine/screen`, `/api/w/:ws/machines/:id/screen/:agente`)
   go through the same table in `maquinas.ts`.
4. **Same answers.** `apps/server/src/aliasesRotas.test.ts` walks the table: for each pair, both
   paths give the same status and body without login, and the same status per method with login,
   and only the old one carries `Deprecation`.
5. **Registered return addresses stay.** The server keeps emitting the old paths where the address
   was registered outside Broto: `/api/agenda/google/volta` (Google OAuth client),
   `/api/sso/:ws/volta` (identity providers) and `/api/oauth/retorno` (apps connected by OAuth).
   Both paths work; the canonical routes are `/api/calendar/google/callback`,
   `/api/sso/:ws/callback` and `/api/oauth/callback`. They switch to the new address in a later
   release, once people have time to register it.
6. **Removal.** The aliases are removed two versions after the one that ships this ADR. A new
   client talking to an older server fails on the English paths, so clients and servers should be
   updated together.

## Consequences

- Every client (web, mobile, desktop, machine, `broto`, scripts, docs) uses the English paths.
- Server logs and metrics show the English path, also for requests that arrived on an old one.
- Removing the aliases is one change: delete the table and `registraAliasesDeRotas`.
