# 0228. The AI login of the machine belongs to the server owner's teams

Date: 2026-12-24. Status: accepted.

## Context

Claude Code and Codex can run on a connected account or on the login of the machine that hosts the server.
That login belongs to whoever hosts, not to a team.

## Decision

The login of the machine is used only by a team that has the server owner (ADR 0226) as an owner. The check
sits where the engine resolves the provider, so it does not depend on how the provider was chosen. Any
other team needs its own account.

## Consequences

- A team outside the rule that relied on the login of the machine now gets the "no AI account" error and
  connects its own.
- The plan card shows the login of the machine only to those teams.
