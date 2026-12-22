# 0188. Claude Code with only what belongs to Broto

Date: 12/17/2026 · Status: accepted (follows ADRs 0025, 0100 and 0162; records the `--strict-mcp-config` of PR #815)

## Context

We measured the real usage of runs from Claude Code's own logs (the `usage` of each call and the shape of the request). The first call of a simple run already started with 106 thousand tokens of context at the median, and on one account with 774 thousand. A "hi" cost close to 100 thousand input tokens.

The cause: `claude -p` loads everything the logged-in account has. The claude.ai connectors, plugins and skills came whole in every call. On one account, there were 732 tools (1.8 MB of definitions), 563 of them from a single connector, plus 15 thousand tokens of skill list and 9 thousand of MCP instructions. Broto's 71 tools added up to about 12 thousand tokens. With `ENABLE_TOOL_SEARCH=false` (ADR 0100), none of it was deferred. The estimate in that decision ("a few hundred tokens") held only for Broto's tools.

This exhausts the 5 hour limit of subscriptions in a few tasks, and each call gets slower.

## Decision

- Claude Code runs with `--strict-mcp-config`: only Broto's MCP, passed through `--mcp-config`, comes in. The account's connectors, plugin MCPs and local configuration ones stay out.
- Claude Code runs with `--disable-slash-commands`: the account's skills and commands stay out. The team's skills still go through Broto (`usar_habilidade`).
- `ENABLE_TOOL_SEARCH=false` stays: without the outside tools, Broto's fit in plain view.

It is the same as what Codex already does with `--ignore-user-config` (ADR 0187).

## Consequences

- The fixed part of each call drops from hundreds of thousands of tokens to the Claude Code base plus Broto's tools.
- A connector the person turned on in their account does not reach the agent through Claude Code. The way for the agent to use an app is to connect it in Broto, with its access and approval rules.
