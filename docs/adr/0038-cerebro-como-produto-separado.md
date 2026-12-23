# 0038. Brain as a separate product and data connectors in it

- Status: proposed, postponed (not entering now; recorded for when its turn comes)
- Date: 2026-12-11

## Context

The team Brain (ADR 0013) lives inside broto.chat: typed notes, per-company rules,
proposal and review by people, cheap section-level reading and export to Obsidian. The app
connectors (ADR 0007) also live in it, and each agent uses the tools of each
connection under Broto's access and approval rules.

On teams that already use agents for real, the same need appears: separating **operation**
(the agents working) from **intelligence** (what the company knows). In practice this is done today
by combining different tools: an agent manager on one side and an enterprise search on the
other, with an agent just to consolidate knowledge. The reason is the same one that led to ADR 0013:
with many agents, raw context blows the window and increases hallucination.

An open source enterprise search solves "what was said somewhere" (it indexes dozens of
raw sources). What is missing is the curated layer on top: "what the company decided is true", with type,
rule, review and cheap reading for agents. That is what the Brain already does, but tied to broto.chat.

## Decision (proposal)

**Two open source products that complete each other, neither depends on the other.**

- **broto.chat**: operation. Agents, autonomy, approvals, machines, action connectors.
- **Brain**: knowledge. Curated notes, rules, review, data sources and cheap reading.
  It serves any MCP client (broto.chat, Claude, Cursor, another manager). If a company
  leaves broto.chat, the Brain stays with whatever it wants to integrate.

**Connector split: the Brain owns the data, Broto owns the actions.**

- Connectors that **read** (Drive, Jira, Slack, CRM, meeting transcripts) can live in the
  Brain, which fetches, curates and applies what never gets in.
- Connectors that **act** (send e-mail, create issue, move lead, deploy) stay in Broto,
  because that is where per-tool approvals, `soLeitura`/`destrutiva` and the per-sector and agent
  rules live (ADR 0014). Routing an action through the Brain would force reimplementing this or let
  the action escape approval.
- An app that reads and acts (Jira, CRM) can be in both: in the Brain with the write tools
  off, in Broto with them on.

**Broto works in both modes, side by side.**

- **Broto connectors**: as today. A solo user does not need any Brain.
- **Brain connectors**: a connection of type `cerebro` (address and token). The Brain is a single
  MCP door that exposes its own tools (search, read note, propose note) and those of the sources
  linked to it, with a prefix (`cerebro__jira__buscar`). For Broto it is one more connection: the tool
  list, per-agent access and approvals stay on Broto's side, which executes the
  call.
- **No duplicates:** if an app exists in both, the workspace chooses the source per app. A repeated
  tool confuses the agent and spends tokens in the prompt.
- **Brain outage:** Broto warns and uses its own connector, if there is one; otherwise the tool leaves
  the list with a clear reason, without blocking the agent.

**The Brain, on its own, needs:**

- **Identity and per-person permission.** Each person's OAuth per source, knowing who is asking (Broto
  passes person and agent) and returning only what that person sees in the source. Without this,
  centralizing becomes a leak. Its own users, groups and SSO (OIDC), matching Broto's.
- **Two ways to read a source.** Indexed (fast, searches everything, works with the source down,
  but requires syncing permission) and live (MCP on the spot, always current, already respects the login).
  Live for a source with sensitive data; indexed only where the permission is simple.
- **Markdown in git as the source of truth**, with the index derived. It closes what ADR 0013
  left for later (sync with git).
- **Intake of raw sources:** transcripts, messages and documents land in an inbox; a curation agent
  proposes notes and a person approves (the "agent proposes" flow that already exists).
- **Same door for everyone:** Broto uses the Brain through the public API, with no internal shortcut. Otherwise the
  standalone Brain becomes a second-class product.

**Path, when its turn comes:**

1. Separate inside the monorepo: `packages/cerebro` with the core (today in `tipos/cerebro.ts`, in the
   engine's memory and on the server), and Broto talking to it only through an interface.
2. `apps/cerebro`: MCP server, REST and events, its own database, today's brain screens.
3. In Broto, the **embedded** brain (default, zero configuration) and the **external** one (address and
   token).
4. Data connectors in the Brain and the raw-sources inbox with curation.
5. Own repository and brand only when the interface stops changing.

## Consequences

- Whoever already has an agent manager can adopt only the Brain; whoever uses both has
  knowledge and operation talking through the same MCP door as any other client.
- The cost of maintaining two products (version, login, installation, documentation). That is why the first
  step is to separate inside the monorepo, not to create another repository.
- The Brain does not compete with enterprise search on number of connectors: it can even read from one as a
  source. The difference is curation, structure and cheap reading for agents.

## Open

- Name and brand of the Brain.
- License: AGPL-3.0 with CLA, like Broto (ADR 0003), or more permissive to be adopted as a part
  of other products.
- Whether the embedded brain stays forever or becomes the external Brain running alongside.
