# 0006. Memory, skills, fallback brain and webhook triggers

- Status: accepted
- Date: 2026-12-09

## Context

Agents forgot everything between conversations, every repeated request had to be explained again,
an expired key took the agent down and routines only ran on a schedule. Local Manager and Grok Bot
solve this with per-agent memory, saved skills, fallback models and triggers.

## Decision

- **Memory** (`memorias`): short sentences per agent, written by the agent (tool `memorizar`,
  access group `memoria`) or by a person. The active ones go into the system prompt of each run
  (up to 50). The person edits and deletes them in the Memory tab or on the "Saved to memory" card.
- **Skills** (`habilidades`): saved steps with a name unique in the workspace (`/name`), for
  everyone or for a single agent. `/name` at the start of a message swaps the request for the steps;
  agents see them in the system prompt and read them with `usar_habilidade`; `salvar_habilidade` lets an
  agent keep what it learned. Three come in every new workspace.
- **Fallback brain** (`agentes.reserva`): if building the provider or the first call fails,
  the run switches once to the fallback and records the step.
- **Main agent** (`ajustes.principalId`): gets in the system prompt a summary of the team's last
  24 h (approvals, runs, deliverables). Lia is the main agent of every new workspace. _(Note: renamed to Seiva on 2026-12-10, see #41; the original text stays as it was decided.)_
- **Webhook trigger** (`rotinas.gatilho`, `rotinas.token`): `POST /api/gatilho/:token`, with no
  session, fires the routine with the body as data. The secret is 24 random bytes.
- **Library**: deliverables get `fixada`; daily usage per agent at `/uso/diario`; estimated
  cost on the front end from the `PRECOS` table (only models with a published price).

## Consequences

Migration 2 adds columns and two tables, without touching old data. The webhook address
is the only API path without a session: whoever has the token fires the routine, so it only shows up
for whoever sees the routine and can be replaced by deleting it and creating another.
