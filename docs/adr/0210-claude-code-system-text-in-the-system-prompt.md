# 0210. Claude Code: the agent's system text goes in the system prompt, so runs share the cache

Date: 2026-12-23 · Status: accepted (continues ADR 0162)

## Context

Each turn of an agent in Claude Code is a new `claude -p`. The provider sent the agent's system text (rules, instructions, team rules, memory, skills, brain index) glued to the turn, as one user message. The prompt cache only reuses a prefix up to a breakpoint, and Claude Code places one at the end of its system prompt and one on the last message. With the system text inside the message, the cached prefix stopped at Claude Code's own system prompt and tools, and every run wrote the agent's system text to the cache again.

Measured on the team's own server, 189 Claude Code runs in three days: the first call of a run read a median of 64K tokens from the cache and wrote 15K. Cache writes cost 1.25× the input, so they were 41% of the input cost, and 65% of them came from first calls. With the CLI itself, the same 20K-token system text and two different questions: sent in the message, the second call wrote 20K tokens; sent with `--append-system-prompt`, it wrote 2.8K and read the rest. Claude Code's cache lasts one hour.

## Decision

- The Claude Code provider passes the agent's system text with `--append-system-prompt`, and the turn (history and the message) alone with `-p`.
- The system text keeps holding only what changes rarely: what changes on every run (history, the last 24 hours, the request) stays in the turn.

## Consequences

- A run of an agent that ran in the last hour reads its system text from the cache and writes only the turn: about 15K tokens written fewer per run, at the write price.
- A change in the agent's instructions, memory or team rules writes its system text again once, on the next run.
- Codex keeps receiving the system text and the turn in one prompt: its provider caches any repeated prefix on its own.
