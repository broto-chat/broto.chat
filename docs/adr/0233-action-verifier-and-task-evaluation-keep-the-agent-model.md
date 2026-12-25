# 0233. The action verifier and the task evaluation keep the agent's model

Date: 2026-12-25 · Status: accepted (amends ADR 0211)

## Context

ADR 0211 made every light request on Claude Code run on Sonnet when the agent used a larger model. Two of those requests decide whether the work is right: the action verifier and the task evaluation. A smaller model judged the work of a larger one and the person was not told.

## Decision

- A light request can ask to keep the model (`keepModel`). The action verifier and the task evaluation do.
- On Claude Code such a request runs on the agent's model. An agent on the default model passes no model, so the account's default applies.
- Everything else in ADR 0211 stands: own system prompt, no tools, no settings, no session. The summary, memory curation, housekeeping judge and meeting calls stay on the smaller model.

## Consequences

- Checking an action or a task costs what the agent's model costs.
- A model set only in the person's Claude Code settings does not reach these two requests, because light requests load no settings.
