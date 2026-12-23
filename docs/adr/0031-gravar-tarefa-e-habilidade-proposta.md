# 0031. Record a task and propose a skill ("Teach Seiva by doing")

- Status: proposed
- Date: 2026-12-11

## Context

The person wants to teach a task by doing it on the live screen and let Seiva repeat it later. The
recording sees what the person types and clicks, so it can capture passwords, tokens and personal data. It is
the most sensitive case in the product: a secret never goes through the model (ADR 0011) and everything leaves a trail.
(Number 0026 is already taken by the visual identity; this one is 0031. Screen spec in issue #275, server in #277.)

## Decision

**Local only.** The recording runs and stays on the person's computer. The recording is never sent to
the cloud, another server or another machine. A remote server does not offer the record button.

**v1 format: structured steps, no image.** Each step is `{ordem, tipo, alvo, valor?, sensivel}`:
type (open, click, type, choose, wait), target described in text (label, role, address)
and the typed value only when it is not sensitive. No screenshots or video in v1.

**Raw data goes away.** The raw record (events as they arrived) exists only until the person approves or
discards it, and expires in 24 hours if nobody decides. On approval only the skill is kept; on
discard or expiry the raw data is deleted. Deleting is logged in the trail (who, when, no content).

**Secret filter on the server.** Before saving and before any excerpt goes to the model, the
server runs each step through a filter (the `redige` of `logSeguro`, plus field rules: password
type, credential autocomplete, key and card patterns). A suspicious value is replaced by
`[oculto]` and the step becomes `sensivel: true`. The filter runs on the server, never only on the screen, and has tests
with password, token, key and card cases (no real keys: `'x'.repeat(n)`).

**Narration is left for v2.** Audio is out for now (it would bring voice, transcription and more personal data).

**Versioned "proposed" skill.** The result is born as a `proposta` skill, with version
1. It becomes `ativa` only when the person reviews and approves it. Editing creates a new version; the previous one
is kept for rollback. No agent uses a proposed skill.

**A sensitive step always asks for a card.** A step with `sensivel: true` (login, payment, send,
delete) becomes an approval card at run time (#166), even with high autonomy. The skill
records that a card goes there, never the value.

## Consequences

- The recording does not leak off the computer and disappears by itself after 24 hours if forgotten.
- The filter can err both ways: hide too much (the person edits the step) or let a secret
  through that has no known name or format. That is why the raw data expires and the step is reviewed before
  activation. The limit is the same as `redige`.
- Without an image, steps on very visual screens are less precise; revisit in v2 with a new ADR.
- Implementation: server in #277 (routes, filter, version, trail, discard, expiry), screen in #275.
  The security review of the server PR is mine (Téo).

## Implementation (server, #277)

Routes: `POST /gravacoes` (filters and stores the raw data, local server only), `GET /gravacoes/:id`,
`POST /gravacoes/:id/aprovar` (creates the `proposta` skill, version 1, and deletes the raw data),
`DELETE /gravacoes/:id` (discard) and `POST /habilidades/:id/ativar`. The raw data expires in 24 hours
(deleted on the next read). A `proposta` skill does not show up for any agent (engine, bar, tool).
Trail: `gravacao.criada`, `gravacao.aprovada`, `gravacao.descartada`, `habilidade.ativada`, without content.
Pending: new version when editing a skill (the `habilidade_versoes` table already exists, only v1 is written).

## Skill from a run (#590)

A run that ended `pronta` also becomes a `proposta` skill, so the next round follows
the steps instead of thinking again. It uses the same format and the same secret filter as the recording:
arguments never go in, only the tool name and the step title, filtered. Calls with errors, without a result and
background ones (find tool, read or save skill, remember) are left out. A step becomes sensitive, and asks for a card when run, if it is
high risk, asked for approval, came from the vault or a command, used a tool that disappeared or whose title failed, or had a secret in the
original title; a sensitive step never carries the title. A title that repeats typed text loses the text, e-mails
become a placeholder and every title stays on one line, cut at 80 characters, because the agent follows the
instruction on the next round. The text is cut at 300 characters before the e-mail regex, whose time
grows with size. At most 50 steps. The function is pure; the server is what saves the skill.
