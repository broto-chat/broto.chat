# 0007. App connections through MCP

- Status: accepted
- Date: 2026-12-09

## Context

Agents only had their own computer, the internet and provider keys. Competitors connect
Slack, Gmail, GitHub and others. Writing one integration per app does not scale; GitHub, Slack,
Notion, Linear, Atlassian, Asana, Sentry and others already publish official MCP servers.

## Decision

- **One MCP client in the engine** (`packages/motor/src/apps.ts`), with the official SDK
  `@modelcontextprotocol/sdk`: HTTP (Streamable HTTP, or SSE when the address ends in `/sse`)
  and stdio (a command that runs on the broto machine).
- **Three ways in:** open, token (goes in the `Authorization` header) and OAuth 2.1 with PKCE
  and automatic client registration. For servers without automatic registration (Asana), the person pastes
  client ID and secret. Tokens, PKCE verifier and credentials are stored encrypted in `segredos`.
- **App tools become agent tools** named `slug__ferramenta`, per
  agent and per connection in `acessos["app:<id>"]` (`nenhum`, `ler`, `escrever`). Risk comes from the
  server annotations: read-only is low, destructive is high, the rest is medium. With the default
  rule, anything that changes something in an app asks for approval.
- **Catalog** in `@broto/tipos` with the official servers checked in Dec/2026 and two local
  reference ones (Playwright and the computer folder). Any other MCP server comes in as "own
  MCP".
- The OAuth return is `GET /api/oauth/retorno`, public, found by `state`; that is why
  `PUBLIC_URL` must be the address the browser uses.
- Clients stay open and are reused (remote ones for 10 minutes, local ones for 1 hour); the tool
  list is stored on the connection, so the agent does not wait on the network for each request.

## Consequences

stdio connections run commands with the broto process permissions: only owners and admins create
connections. A connection that fails gets an "error" state and message, without taking the agent down. The
tests use an in-memory MCP server and one over stdio; no test talks to the network, so OAuth
against real servers is checked by hand.
