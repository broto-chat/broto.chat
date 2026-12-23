# 0091. A correction becomes a rule: the person decides, the agent turns it into a check

- Status: accepted
- Date: 2026-12-15
- Related: 0087 (project contract), 0089 (high-confidence loop)

## Context

When the person corrected an agent, the correction went to its memory, as text. Text is not
reproducible: another agent does not know it, the same agent forgets it or uses the note to justify
itself. And the agent tends to turn any small correction into a permanent rule. What scales is the
correction becoming a check that always runs, but only when it holds forever.

## Decision

1. **Tool `adicionar_regra`** (commands group): writes a rule into the repository's `broto.json`,
   with a pattern, files and the message on how to fix it. Without a contract, the project gets one.
   Existing cases go into the ratchet, and the agent receives how many there are and where. An
   invalid rule writes nothing. The write goes through the agent's commands, on its machine when it
   has one.
2. **The person chooses what becomes a rule**: in the direct conversation with an agent that runs
   commands, each of their messages has a "Turn into a project rule" button. It sends the agent the
   request with the correction quoted: use `adicionar_regra`, fix the cases it can, send it in the PR
   and, if it cannot be checked with a pattern, propose a code change that makes the error
   impossible.
3. **Memory is not the place for code rules**: the description of `memorizar` sends a checkable code
   correction to `adicionar_regra`, and the prompt for agents that run commands says the same.

## Consequences

- The new rule shows up in the PR (broto.json and ratchet), and the review decides whether it stays.
- A correction that needs judgment stays as text (instructions, skill) or becomes an API change.

## Update: the number of rules on the operations panel (2026-12-21, #749)

A healthy loop makes the contract grow: each repeated correction becomes a rule. That is why the
number of rules became a metric. The `contrato.verificado` event (from the author and the verifier)
carries `regrasNoContrato`, the size of `regras` in the checked contract. The operations panel shows,
per project, next to the verifications of the last 30 days, how many rules the contract has in the
most recent verification, how much that changed since the first verification in the window and a
series with the last value of each day (`evolucaoDasRegras` in `packages/tipos/src/operacao.ts`). The
count covers verifications of any branch: a new rule appears when the agent checks the PR that
creates it, before merging. Old verifications, without the field, are left out of the series.
