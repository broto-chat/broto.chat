# 0174. Claude Code version in AI and usage

Date: 2026-12-17 · Status: accepted

## Context

The server only knew whether `claude` existed (`Bun.which`). Agents using Claude Code ran with
whatever version was installed, and nobody saw when it fell behind.

## Decision

- **Installed version:** `claude --version` on the server, cached for 10 minutes.
- **Newest version:** the `latest` tag of `@anthropic-ai/claude-code` in the npm registry, cached for
  6 hours. With the registry down, the last known one applies; with none, the screen shows only the
  installed one.
- **Update:** `claude update`, requested by someone with `chaves.ia`, one at a time, with a 3-minute
  limit. Sessions already running keep the old version until they finish.
- Routes in `rotas/claudeCode.ts`; the screen shows the "Claude Code on this server" line in AI and
  usage with the "Update available" badge.

## Consequences

- One npm query every 6 hours per server.
- Broto still does not keep its own copy of `claude`: whoever installed it out of reach of
  `claude update` sees the error on screen.
