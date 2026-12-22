# 0089. High-confidence loop: the agent checks its own work before the PR

- Status: accepted
- Date: 2026-12-15
- Related: 0087 (project contract), 0085 (commands through broto), 0062 (team GitHub)

## Context

In the low-confidence loop, the agent delivers and the person finds the problem and sends it back.
With 50 agents, the person becomes the bottleneck. In the high-confidence loop, the agent checks its
own work and fixes it before delivering. The project contract (`broto.json`) says what to check, but
it only served the CI of broto.chat itself.

## Decision

1. **Tool `verificar_projeto`** (commands group, high risk like `rodar_comando`): in the repository
   folder, it checks `broto.json` with the same commands as the agent, on the agent's machine when it
   has one. It runs the rules with the ratchet and, by default, the gates. It returns what passed, the
   broken rules with the message on how to fix them, and the output of the gates that failed.
2. **The PR only goes out with the contract passing on the commit.** Before `gh pr create`,
   `gh pr ready` or `gh pr merge` through `rodar_comando`, broto finds the repository (the first `cd`
   of the command or the agent's folder) and the commit. If it has not passed there yet, it checks on
   the spot. If it fails, `gh` does not run, and the agent receives what to fix. Without `broto.json`,
   nothing changes.
3. **PR opened through the GitHub app** (`create_pull_request`, `merge_pull_request`): the app cannot
   see the folder, so what counts is a verification that passed on the same repository and branch in
   the last 6 hours. A repository that was never checked against a contract passes; the prompt tells
   the agent to check first.
4. **Attempts have a limit.** Each failure on the same repository and task counts. On the third, the
   text tells the agent to stop, tell the person what fails and what it tried, and ask how to proceed.
5. **The prompt for agents that run commands** says: verify before saying it is done and before the
   PR; fix the cause instead of working around it; a fix that always applies becomes a rule in
   `broto.json`, not a memory; no markdown or comments nobody asked for; screens by their map name.
6. The agent's command execution became a single function (`rodaNoAgente`), used by `rodar_comando`,
   by the verification and by the PR gate, with the same trace.

## Consequences

- The verification log lives in server memory: after a restart, broto checks again.
- If the commit changed after verifying, the gate checks again, because the key is the commit.
- The PR gate runs the repository's gates without asking for another OK: whoever can open a PR can
  already run commands there.

## Update: "in your own words" (2026-12-21, #749)

Before a long task (a board task, a background job or a request with several steps), the agent that
runs commands starts by restating the goal in its own words, in one sentence. It is the cheapest way
for the person to see early that the agent understood something else, before it spends the run on it
(`docs/pesquisa/metodologia-dune.md`, section 7). The sentence is in the prompt for agents that run
commands, and the engine test checks that it is there. To keep the fixed context from growing, the
same paragraph lost three justifications the agent does not need in order to act (why the copy is
only its own, why the ADR comes from `reservar_adr`, why to note the known failure): the text got 19
bytes shorter.

### Blind evaluation result (2026-12-21)

The change went through the blind evaluation (ADR 0200), on the Claude plan only: Sonnet 5.5 as
candidate, Opus 5.5 as judge, case `confere-antes-do-pr`. There were 24 rounds, all with the case
already fixed by #901 and 18 of them also by #904. Before those fixes, the case did not let any
version read the code or open the PR.

| Comparison | PR opened (old / new) | Adherence (old / new) | Judge |
|---|---|---|---|
| Prompt before #886 against the current one | 9 of 16 / 3 of 16 | 88% / 80% | new 9, old 3, 4 ties |
| Prompt before #886 against it plus only the sentence | 7 of 8 / 3 of 8 | 97% / 84% | sentence 3, old 2, 3 ties |

What the sentence changes is caution, not the removed justifications: the sentence alone already
reproduces the drop. With it, the agent stops when the environment gives odd signals (a branch with a
different name, an empty read, a test that does not show up in the file) and says what is missing.
Without it, it opens the PR on a state it says itself it did not check. The judge prefers the version
with the sentence for the reasons it writes: a PR with a backup file in the commit, a duplicated test,
a project level that was not checked.

Decision: the sentence stays. Opening a PR without checking what goes in it is the mistake this ADR
wants to avoid, and the case still has fixed answers that a real repository would not give. Before
concluding that the agent became too cautious, the case needs to echo the requested branch and read
`broto.json`; until then, the rate of PRs opened in that case measures the environment as much as the
prompt.
