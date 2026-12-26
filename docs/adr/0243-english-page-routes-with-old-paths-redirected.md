# 0243. English page routes, with the Portuguese paths redirected on the client

- Status: accepted
- Date: 2026-12-26
- Related: 0202 (English API paths with aliases), 0199 (English as the project language), 0088 (function map)

## Context

ADR 0202 moved the HTTP API to English. The paths a person sees in the address bar were still
Portuguese: `/w/:ws/caixa`, `/w/:ws/ajustes/conta`, `/w/:ws/reunioes`, `/convite/:token`. They also
live outside the app: bookmarks, the installed PWA, push notifications already delivered, emails
already sent (invites, password reset), pairing QR codes, links the agents wrote in messages and
memory, deep links of the desktop app and the notch, and the function map the agents use to pilot
the screens.

## Decision

1. **English is canonical.** The page routes of the web app are `/w/:ws/inbox`, `/work`, `/team`,
   `/library`, `/meetings`, `/settings`, `/new`, `/usage`, `/a/:id/:tab` and `/c/:id`, with their
   second and third segments (`/settings/ai/usage`, `/team/org-chart/:person`, `/a/:id/brain`,
   `/library/skills`). `/convite`, `/parear`, `/redefinir-senha` and `/entrar` became `/invite`,
   `/pair`, `/reset-password` and `/sign-in`. The mapping is in `packages/types/src/renamedPages.ts`.
2. **One normalizer.** `currentPagePath(address)` rewrites an old path (relative, with `/w/:ws`, or
   a full URL of the server) to the new one, keeping parameters, query and hash. It only touches the
   segments it knows, so ids, tokens and other sites' paths are never changed, and it is idempotent.
3. **Old paths keep working on the client.** The router normalizes the address when the app opens
   and on every back or forward step (it rewrites the history entry), and `go()` normalizes whatever
   it is given: a `broto:ir` event from the desktop app, a hash route of the demo, a link of an
   older notification. The server keeps serving the same app shell for any path, so an old link
   opens, redirects to the new one and loads the screen. No server redirect is needed.
4. **Function ids follow the routes**: `ajustes-conta` is `settings-account`, `equipe-lista` is
   `team-list`, `inicio` is `home`. The function map (`docs/mapa-de-funcoes.json`), the proofs list
   in `broto.json` and the route files use the new ids and routes.
5. **Internal keys moved with the segments** when they were the same string (tab and section
   keys), so there is one vocabulary on a screen. Two names were left alone on purpose: the page
   `nome` of each function (`caixa`, `equipe`, ...), which is a CSS hook (`pagina-caixa`), and the
   `VITE_ROTA=memoria` build flag. The stored preference of the team view still accepts `lista`.
6. **Emitters change in their own steps.** The mobile router files, the server (emails, push
   payloads, OAuth and SSO returns, notices) and the desktop deep links switch to the English paths
   after the web app understands both, in separate changes. The registered return addresses of ADR 0202
   point 5 keep their old API path as an alias.

7. **Emitted addresses.** The server now writes the English paths in emails, push payloads, OAuth
   and SSO returns, and notices: `/invite/:token`, `/reset-password`, `/pair`, `/w/:ws/inbox`,
   `/w/:ws/library`, `/w/:ws/meetings`, `/w/:ws/settings/apps`, `/w/:ws/settings/account`. This
   replaces point 5 of ADR 0202: the return addresses sent to Google, to the company login provider
   and to the apps connected by OAuth are now `/api/calendar/google/callback`,
   `/api/sso/:ws/callback` and `/api/oauth/callback`. The old paths still answer, so a flow that
   started before the update ends normally. An app connected by OAuth keeps the address it was
   registered with (`/api/oauth/retorno`) while its stored registration lists it. A Google client
   or a company login provider that only lists the old address must add the new one before the next
   sign-in; the Settings screens already show the new address.

## Consequences

- A link or notification written by any older version still opens the right screen.
- New code never writes an old path. Removing the old paths later is deleting the old side of the
  table in `renamedPages.ts`, nothing else.
- The mobile app and the desktop notch have their own path vocabularies; they get their own
  step.
