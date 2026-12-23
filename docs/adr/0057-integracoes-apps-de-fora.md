# 0057. Integrations: outside apps write in channels with their own token

- Status: accepted
- Date: 2026-12-14
- Related: 0056 (agents speak and ask)

## Context

broto only received from outside through a routine trigger (`/api/gatilho/<token>`) and the personal MCP connector,
which acts as the person. There was no way for a support bot, a form or a monitor to join the team's
conversation as itself and call an agent.

## Decision

1. **Integration** is a workspace record with a name, allowed channels and its own token
   (`brti_…`). The token appears once; the database stores only the hash and the beginning (`prefixo`) so the person
   can recognize it.
2. **Public API** at `/api/v1`, with `Authorization: Bearer brti_…`:
   - `GET /canais`: the channels it can write in.
   - `POST /mensagens` with `canal` (`#name` or id), `texto` (up to 8000) and optional `threadId`.
3. The message goes out with `autorTipo: 'integracao'`. The screen shows the app name, the "app" badge and a
   plug icon, never the face of a person or an agent.
4. **@ calls an agent** as in a person's message, respecting the channel's reply mode. The agent
   receives the flagged text: "<app> (outside app, not a person) wrote…".
5. **Safeguards.**
   - Only the chosen channels.
   - 60 messages per minute per integration.
   - A wrong token counts toward the per-IP limit, the same as `/api/gatilho`.
   - Disconnecting revokes immediately.
   - Creating and changing require the `apps.conectar` permission.
   - Everything goes in the audit trail: created, message, revoked.

## Consequences

- Outside apps join the team without a person's account and without going through login.
- The Integrations tab, in Settings › Apps, shows the address, the connected apps and an example with
  `curl`.
