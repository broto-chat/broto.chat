# 0008. Team wiki, inbox and the Broto with personality

- Status: accepted
- Date: 2026-12-09

## Context

Memory is per agent, so what holds for the whole team (clients, writing style, how to
deploy) was repeated in each one or nowhere. What needed a person was
scattered: approvals on Home, mentions in channels, failures and deliverables on different screens. And
the Broto showed the agent's state, but did not react to whoever uses the product.

## Decision

- **Wiki** (`paginas`, migration 5): markdown pages per workspace, with a unique address
  (`slug`), author and last editor (person or agent), pinned at the top. `[[address]]` links one
  page to another. Agents get only the index in the system prompt (up to 40 titles) and read the text with
  `ler_wiki` (by address or search); `escrever_wiki` creates or rewrites the whole page. Both
  are in the new access group `wiki`, which comes with write enabled.
- **Inbox** (`caixas`, migration 6): built on the fly by the pure function `montaCaixa`
  (in `@broto/tipos`, the same on the server and in the demo) from pending approvals,
  tasks in review, @mentions in the person's conversations, failures, deliverables and pages an agent
  touched in the last 14 days. Per person it stores only when they last saw the inbox and the archived
  keys. What requires action cannot be archived: it leaves when resolved.
- **Broto with personality** (`agentes.expressao`, migration 4): resting expression chosen
  from ten in the mascot engine. Reactions (approved, refused, memory, deliverable, task done)
  are front end only: the store reacts to notices and calls `reage()` on every Broto of that agent.

## Consequences

The inbox has no items table: nothing to sync or clean up, at the cost of recomputing on every
request (cheap, with per-query limits). A deleted message disappears from the inbox by itself. The wiki
goes into the system prompt only as an index so as not to spend context; an agent that needs the text makes
one extra call.
