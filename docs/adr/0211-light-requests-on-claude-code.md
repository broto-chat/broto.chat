# 0211. Light requests on Claude Code: no tools, their own system prompt and a smaller model

Date: 2026-12-23 · Status: accepted (continues ADR 0210; the smaller model for the verifier and the evaluation is amended by 0233)

## Context

The engine asks the agent's provider for short answers that need no tools: the conversation summary, the action verifier, the task evaluation, the memory curation, the housekeeping judge and the meeting summaries. On Claude Code each of these was a full `claude -p`: Claude Code's own system prompt, every built-in tool, the person's settings and the agent's default model, often the largest one. Measured with the provider itself, a one-sentence summary of two messages cost 70,840 input tokens (cache weighted as in ADR 0162).

## Decision

- A request can say it is light (`leve`). On Claude Code a light request replaces the system prompt with its own (`--system-prompt`), turns the tools off (`--tools ""`), loads no settings (`--setting-sources ""`), keeps no session and runs on Sonnet, unless the agent already uses Haiku or Sonnet.
- The summary, verifier, evaluation, curation, housekeeping judge and meeting calls are light.
- Other providers ignore the flag: on the APIs these calls already go without tools, and Codex has no equivalent switch yet.

## Consequences

- The same summary cost 1,131 tokens: about 60 times less per small call, on a cheaper model.
- A light call cannot read files or run commands. None of these calls did: they get everything they judge in the request text.
