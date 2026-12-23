# 0061. Reads from official apps do not ask for approval, and "always approve" settles identical requests

- Status: accepted
- Date: 2026-12-14
- Changes: 0047 (trust in MCP app tools), item 1

## Context

Under ADR 0047, every app tool comes in as a medium-risk write, until the person marks which ones
only read. In Balanced mode, each read from an app asked for approval.

In real use with GitHub, Seiva asked for approval to:
- see the profile;
- search repositories;
- list the branches of five repositories, one request for each.

The person clicked "always approve" and the next request came anyway. There were two reasons:
- each tool is a new request;
- when the agent asks for several at once, identical requests were already waiting before the first "always".

Nobody marks the dozens of GitHub tools one by one as read-only.

ADR 0047 distrusts the server's annotation because any MCP server can say a tool
only reads and lie. The official GitHub or Atlassian server is not just any server:
it is the vendor of its own data, and the person already trusted it when signing in with the account.

## Decision

1. **Official app.**
   - It is a catalog app, connected over HTTPS at the same address (origin) the catalog uses for it.
   - GitHub through the broto app (ADR 0054) also counts.
   - A custom server (`mcp`), a local command and an address different from the catalog do not count.
2. **In an official app, a tool the server marks as read-only, and not as destructive, counts
   as a read without the person marking it.** It gets low risk, falls under "read" access and, in
   Balanced mode, runs without asking for approval.
3. **The person's decision wins.**
   - Unchecking (`leituraDaPessoa: false`) holds the tool as a write, even in an official app.
   - Their choice stays when the app relists the tools, as long as the definition is the same.
   - In the other apps, everything follows ADR 0047.
4. **"Always approve" also approves the requests already waiting.** Those from the same agent and the same
   tool count. In an app, the definition fingerprint must also be the same. An action that cannot be undone
   keeps asking one by one.

## Consequences

- Reading GitHub, Jira and Confluence stops asking for approval in Balanced mode. Creating, commenting, merging and deleting
  keep asking.
- An agent that fires several identical calls asks only once.
- If a vendor wrongly marks a write tool as a read, it runs without approval. Whoever manages
  the app can uncheck that tool on the app's screen.
- The regional addresses the catalog lists for the same vendor (`enderecos`, like Datadog
  EU) count as the catalog's address.
