# 0183. Claude Code subagents arrive with access and model

- Status: accepted
- Date: 2026-12-17
- Related: 0108 (bring agents from Claude Code), 0135 (agents that do not get stuck)

## Context

In the Claude Code import (0108), the `tools` list and the `model` of each subagent fell under "does
not come over". A reviewer made to only read (`tools: Read, Grep`) arrived with the default access,
and a dev with `Bash` arrived without a terminal. Each agent had to be adjusted by hand afterwards.

## Decision

1. **`tools` becomes access** (`acessosDoSubagente`, pure): `Bash` turns on the terminal; `Edit`,
   `Write` and `MultiEdit` give files to write, and `Read`, `Grep` and `Glob` to read; `WebFetch` and
   `WebSearch` give the internet to read. What is not in the list stays off. With no `tools`, the
   subagent inherits everything there, and arrives here with terminal, files and internet.
2. **A package only touches terminal, files and internet.** The access in a `broto.time` goes
   through `acessosDoPacote`, which ignores management, the vault and the rest: an imported file
   never grants management or vault power. The other groups follow the workspace default.
3. **`model` comes when possible.** With the Claude Code import brain, `opus`, `sonnet`, `haiku` or
   a `claude-*` id becomes the agent's model; on Anthropic, the nickname becomes the catalog id.
   With another provider, or `inherit`, the model chosen in the preview applies.
4. **What has no equivalent is still reported.** `mcp__<app>__*` tools list the app to connect in
   Apps, and unknown tools appear by name. The preview shows, for each agent, the access and the
   model that arrive.

## Consequences

- A Claude Code team arrives with each agent able to do what it could there, with no manual adjustment.
- Importing again updates these three accesses if the source changed, over what the person adjusted here.
