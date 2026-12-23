# 0209. A client repository without a contract gets one proposed, once

- Status: accepted
- Date: 2026-12-23
- Related: 0087 (project contract), 0092 (trust levels), 0196 (contract born in a client project), 0208 (gates from the project's scripts)

## Context

Until now a client contract was born only when the person corrected something and the agent used
`adicionar_regra`. A team that never corrects in the right words never gets one, and the agents keep
working on that repository with no rule and no gate: `verificar_projeto` only says "no broto.json,
run the tests". With 0196 and 0208, everything a first contract needs can be found in the repository
itself.

## Decision

1. **The agent is told where it already is.** On the first code work in a repository of the
   workspace with no `broto.json` (the result of `preparar_copia`, or of `verificar_projeto` with no
   contract), the tool result says so and asks for a separate PR: a new copy and branch, `propose_contract`
   there, `verificar_projeto`, and a PR with only `broto.json` and the ratchet, after the task's PR and
   never mixed into it. It is a line in a tool result, not in the system prompt: it costs nothing in
   the repositories that have a contract.
2. **Automatic, not offered.** Same reasoning as 0196 point 4: the PR is the question. The person
   reviews it like any contract change (0092: a contract file never merges by itself), the ratchet and
   the passing-only gates keep it from breaking anything, and asking first would be one more question
   with an almost always yes answer, which agents tend to skip.
3. **Once per repository, remembered in the workspace.** The memory is the workspace event log,
   keyed by the GitHub repository: `contract.suggested` when the agent is told, `contract.proposed`
   when `propose_contract` creates the contract. After `contract.proposed` the repository is never
   brought up again, whether the PR is open, merged or closed: closing the PR is the person's no, and
   it is not asked again. If the agent was told and did nothing, it is told again at most once a week,
   so a missed line does not lose the proposal and a busy team is not nagged on every task. Each
   workspace keeps its own memory.

## Consequences

- The first task in a new repository ends with two PRs: the task and the contract.
- A person who wants the contract back after closing its PR asks for it, and the agent runs
  `propose_contract` by hand.
- A repository outside GitHub has no key for the memory, so it is not brought up.
