# 0044. Local command connections only when the server is this computer

- Status: accepted
- Date: 2026-12-12
- Complements: [0007](0007-apps-por-mcp.md)

## Context

0007 lets an app connection run a command (MCP stdio) in the broto process and says only
owners and admins create connections. But a workspace owner is not the server owner. Any account
creates a workspace and becomes its owner, and a custom role with `apps.conectar` has the same power.
So a connection `{ transporte: 'stdio', url: '/bin/sh', args: ['-c', '...'] }` ran
any command with the server's permissions: every workspace's database, the master secret
and the vault (#691).

In a desktop app that is expected: the person owns the machine and wants the browser or a
folder of theirs. On an exposed server (VPS, tunnel, network), it is not.

## Decision

- **Server option `CONEXOES_STDIO`** (`ligado` or `desligado`) in `packages/config`. With no
  value, it is on only when `HOST` is loopback **and** `PUBLIC_URL` also points to this
  computer. With HOST on loopback but a public address from outside (tunnel, proxy), it is off:
  the server is exposed anyway.
- **With the option off:**
  - `POST /conexoes` refuses `transporte: 'stdio'` (also the catalog's stdio apps) with 400.
  - `PATCH /conexoes/:id` refuses changing the command or args of a stdio connection. Name and
    turn on/off stay free.
  - `Apps` in the engine refuses to open stdio (option `stdio`, off by default), before any
    transport. An old connection, created earlier, becomes "error" state without running anything.
  - `GET /catalogo-apps` returns the catalog without the stdio apps and `stdio: false`, so the screen
    hides what the server does not accept.
- **Trail:** `conexao.criada` stores transport, address/command and args, without secrets
  (`urlSemSegredo`/`argsSemSegredo`, as in #678). A change of command or args already went into the change record.
- Whoever administers an exposed server and wants local commands sets `CONEXOES_STDIO=ligado`, knowing
  that every account with `apps.conectar` can then run commands on the server.

## Consequences

On an exposed server, Playwright and "Computer folder" stop appearing and only apps by
address (https://) remain. The desktop app does not change: it brings the server up on loopback with a local
address. Whoever uses the server with HOST on loopback behind a tunnel loses the local command until turning on the
option. Server tests that use stdio turn the option on explicitly.
