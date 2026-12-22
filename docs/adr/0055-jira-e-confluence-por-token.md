# 0055. Jira and Confluence by API token, besides OAuth

- Status: accepted
- Date: 2026-12-14
- Related: 0047 (trust in MCP app tools)

## Context

The Jira and Confluence connector (Atlassian Rovo MCP, `https://mcp.atlassian.com/v2/mcp`) only came in
through OAuth. On a customer's VPS this usually gets stuck: the Atlassian organization admin has to allow the
domain of each MCP client (Rovo MCP server › Domains). Rovo MCP also accepts an API token, when the
admin turns on that entry: a personal token as `Authorization: Basic base64(email:token)` and a service
account key as `Authorization: Bearer <key>`. An API token does not go through the domain list, but
is still subject to the organization's IP list.

## Decision

1. **Token modes in the catalog.** `AppCatalogo.modosToken` lists other token entries for an app.
   Atlassian gains `pessoal` (email + API token, becomes `Basic`) and `servico` (service account
   key, goes as `Bearer`). OAuth remains the default.
2. **The server builds the header.** The route receives `modoToken`, `email` and `token`, checks that the mode
   exists for that app, that the email is valid when the mode asks for one, and that the service key has no
   space (no way to sneak in another scheme). It stores the ready value in the vault, like any token.
3. **The screen explains what the admin needs to do.** For OAuth, the domain list notice; for the token
   modes, where to generate it and that token entry must be turned on.

## Consequences

- A customer without admin access to allow a domain gets in with a personal token the same day.
- The agents act as the token's person (or as the service account), with whatever they can do in Jira and
  Confluence.
- Changing the token of a `pessoal` connection requires creating the connection again (changing the token still
  does not ask for an email).
