# 0027. MCP bridge and person's connector: limits, token and risks

- Status: accepted
- Details: [ADR 0025](0025-conector-mcp-da-pessoa-e-ponte-do-claude-code.md) (does not supersede it)
- Date: 2026-12-10

## Context

Two MCP doors (HTTP, JSON-RPC, no SSE flow) expose broto.chat's tools to outside programs. Both
give real power (creating agents, touching the vault, sending work to colleagues) and were born
without a decision record:

- Claude Code, when it is an agent's brain ([ADR 0005](0005-motor-de-agentes.md)),
  runs as its own program and needs to call broto's tools.
- The person wants to use broto.chat from inside claude.ai, which only accepts a connector
  address and does not allow setting a header.

## Decision

### The run bridge: `/api/mcp/ponte`

- **One token per run.** When an agent run with `claude-code` starts, the engine draws 24 random
  bytes (base64url), stores them in an in-memory table (token → tools of that run) and hands them
  to the program in `Authorization: Bearer`. The token is valid only while the run lives: it is
  erased in the engine's `finally`, on success, failure or cancellation. After that the bridge
  answers 401. It does not go to the database or to logs and does not survive a server restart.
- **Groups outside the bridge.** The tools of the `arquivos` and `comandos` groups are neither
  listed nor callable through the bridge (the call returns "You do not have the tool X"). Claude
  Code already does this in the agent's folder with its own tools, and exposing another command or
  file route would open a parallel path that escapes its rules.
- **Same autonomy and same approval.** Each call through the bridge goes through the same `decide`
  of [ADR 0014](0014-autonomia-em-camadas.md): deny returns an error with no workaround; ask
  creates the approval, notifies the person and the call only returns when someone decides (up to
  30 minutes; no decision is an error); automatic mode goes through the verifier. The result enters
  the effects log of [ADR 0021](0021-efeitos-avaliador-curadoria-e-traco.md). The bridge is not a
  permission shortcut.
- **Internal address.** The program arrives through `ENDERECO_INTERNO` or `http://localhost:PORT`.
  The traffic stays on the server machine.

### The person's connector: `/api/mcp/pessoa[/<token>]`

- **`brt_` token.** It is the personal token the person creates in Your account (the same one as
  the CLI and scripts): `brt_` + 24 random bytes. The server stores only the hash
  (`hashDoToken`), as with sessions. The token does not expire on its own and is valid until the
  person deletes it, which is how access is cut.
- **Where it goes.** In the `Authorization: Bearer` header or, for claude.ai, at the end of the
  address (`/api/mcp/pessoa/<token>`). The format `brt_[\w-]+` is checked before any query.
  Over HTTP the token travels in clear, so the screen only treats as safe HTTPS, the machine
  itself (`localhost`, `127.*`, `::1`) and the tailnet (`*.ts.net` and the CGNAT range
  100.64.0.0/10, where Tailscale hands out addresses, already encrypted by WireGuard).
- **The person's permissions.** Each tool calls the server's own API with the same token, so
  exactly what the person can do applies (roles, visibility scope from
  [ADR 0016](0016-escala-de-empresa-visibilidade-e-sso.md) and [ADR 0019](0019-scim-saml-e-escopo-completo.md),
  approvals). The connector never gets a service path with more power.
- **No OAuth: `/.well-known/*` returns 404 in JSON.** Whoever looks for OAuth discovery gets 404,
  and not the app page (which would be 200 with HTML and confuse the client).
- **Invalid token:** 401 with JSON-RPC error `-32001`. GET returns 405 and DELETE 200.

## Accepted risks

- **Key in the address.** The token in the path may show up in history, proxy logs and
  referrers. Mitigation: it is revocable, it is worth only what the person can do, and the
  end-to-end address belongs to claude.ai. Server access logs must not record the path of `/api/mcp/pessoa/`.
- **HTTP without TLS.** The local server listens on `http://127.0.0.1`. The run bridge stays on
  the same machine, where the risk is the same as any local process. The person's connector, if
  exposed by `http://` outside localhost, sends the token in clear. For outside reach, use HTTPS
  ([ADR 0024](0024-app-de-computador-modos-e-este-computador.md): `tailscale serve` or a tunnel
  with TLS) and `PUBLIC_URL` with `https://`. The connector screen must show the warning when the
  public address is not HTTPS.
- **Leaked bridge token.** It only works while the run is going and gives only what the agent
  could do, under the same approvals.

## Consequences

- Changing what the bridge exposes (groups) or the token's lifetime requires a new ADR that supersedes this one.
- Tests in `apps/server/src/mcp.test.ts` cover the protocol; tests are missing that the bridge
  denies `arquivos` and `comandos` and that the token disappears after the run (to be opened as an issue).
