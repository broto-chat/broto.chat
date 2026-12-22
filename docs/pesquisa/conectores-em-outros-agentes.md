# Connectors in other agents

Read on 2026-12-17, only the open documentation and code, to compare with broto. An experience
reference, never a source of code (see AGENTS.md).

## openbot (nightly-labs/openbot)

- **What each thing is:** "connector" is an entry built into the app (GitHub, Slack and others). "Plugin"
  is a package with an MCP server, its skills and the store text, one `plugin.json` per app
  (267 in the catalog).
- **Guide for the model:** none per app. The `plugin.json` has store text and example requests; the
  per-vendor notes live in a README, for people.
- **Large list:** the product's own tools sit behind search, description and call, with
  about 11 always in sight. MCP ones go to each provider, which defers in its own way. In Claude, native
  search stays on and the essential tools go with `alwaysLoad`.
- **Guarantee:** a script in CI validates each catalog entry (fields, https, way to sign in,
  no secret) and refuses an outdated generated catalog. A byte budget holds the agent's
  own context.
- **Warnings that apply to us:** a deferred tool costs one extra round, and the model sometimes does not
  even look for it. The critical ones stay always in sight.

## agentes-chat (agentes-chat/agentes-chat)

- **What each thing is:** "connector" is an MCP server or API that the organization connects once, with
  scopes per agent. The catalog lists each exposed tool, and a tool outside the list does not reach
  the model. "Plugin" is a program pinned to a version and installed on an agent, with a `teach` text
  that goes into the prompt when it is ready.
- **Guide for the model:** only in plugins (`teach`) and in the `instructions` of the MCP server of a
  custom app, cut at 4,000 characters and marked as outside text. For a catalog app, the vendor's
  `instructions` stay out on purpose.
- **Large list:** above 40 tools or 100 thousand characters, the app becomes a search and use pair
  with local BM25. In Claude Code, its own tools are marked with
  `_meta "anthropic/alwaysLoad"` and the rest waits behind native search.
- **Guarantee:** tests check required fields, https and the logo of each entry; the `tools/list` of the
  MCP server itself has a character budget in a test.
- **Warnings that apply to us:** taking search out of Claude Code's tool list makes it list
  everything; changing the list midway breaks the prompt cache; the agent should not say that a tool
  does not exist, but what is missing and who connects it.

## What we take

- The per-app guide, which neither of the two has for the catalog (ADR 0172).
- The per-app ceiling for deferring (broto uses 60 tools in its own loop, ADR 0041).
- The two ways to defer on the Claude Code bridge: native search with `alwaysLoad` on ours, or
  our own dispatcher.
- A test on the catalog, as both do.
