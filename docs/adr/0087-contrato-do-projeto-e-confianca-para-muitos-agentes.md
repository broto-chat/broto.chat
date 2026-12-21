# 0087. Project contract: trust for many agents comes from the environment

- Status: accepted
- Date: 2026-12-15

## Context

We want to manage 50 agents at the same time, in the development of broto.chat itself and in the
projects of people who use broto. Reviewing more does not scale: with dozens of PRs a day, the
person becomes the bottleneck and quality drops. Teams that already run thousands of agent PRs a
month arrived at the same order of investment, from cheapest and most reliable to most expensive:

1. **The code and automatic checks.** A good API, folder structure and rules that always run. The
   agent copies what it finds in the code: a bad pattern spreads like a weed.
2. **Verification.** The app running with proof (screenshot, video, state diagram), property tests,
   invariant checks.
3. **A little text.** Rules, skills and AGENTS.md, only for what calls for judgment.
4. **Human review**, the most expensive, last.

Two practical consequences:

- **Every correction made to an agent becomes a deterministic check**, or disappears for good
  through a better API. One more line in AGENTS.md is not reproducible; the agent forgets it or uses
  it to justify itself. Over time there is less left to review.
- **You do not automate a bad loop.** First the rule that stops new cases, then the cleanup of the
  old ones, then verification. Only then automatic triggers and merging without review.

In broto.chat, several AGENTS.md rules were just text: environment variables only in the config,
color only through tokens, own components, no dash characters. There were already cases breaking
each one.

## Decision

1. **Project contract.** Every repository can have a `broto.json` at the root saying what "done"
   means there. broto.chat has its own, and client projects get the same format. Fields:
   - `portoes`: commands that must pass (lint, types, tests...), each with a time limit.
   - `regras`: forbidden patterns, checked with `git grep -E` (files not yet in git are included),
     each with the message on **how to fix it**. `tipo: "arquivo"` checks the path, to block for
     example stray markdown outside `docs/`.
   - `catraca` (default `broto.catraca.json`, next to the contract and versioned): how many
     occurrences each file already had. The number only goes down. A new file starts at zero.
     Adopting a rule on code that already has cases is explicit (`--adotar`) and shows up in the
     diff.
   - `mapa`, `provas` and `confianca`: the function map, how to produce proofs and the autonomy
     level (0 to 3). The next PRs use these fields.
2. **Pure logic in `packages/tipos/src/contrato.ts`.** Validate, build the command, read the output,
   count, compare and lower the ratchet. What runs it is `scripts/verificar.ts` here, and the engine
   in the agent's folder in client projects.
3. **In broto.chat:** `bun run verificar` checks rules and ratchet; `--portoes` runs the gates;
   `--descer` writes the lower ratchet after a cleanup; `--adotar <id>` writes to the ratchet what a
   new rule finds today; `--json` gives the result as JSON, for agents. It exits with 1 if things
   got worse, if the ratchet ended up above the code or if a gate failed, and with 2 if the contract
   is invalid. CI has the "project contract" step, and `bun test` checks the same. Verification
   fails when things get worse **and** when the ratchet ended up above the code: the improvement is
   locked in within the same PR.
4. **Today's rules**, each with the ratchet of what already existed: `env-so-no-config`,
   `cor-so-por-token`, `controle-nativo`, `sem-travessao`, `timer-zero`, `console-solto`,
   `checagem-desligada`, `sem-any`, `markdown-fora-de-docs`, `adr-citado-no-codigo` and
   `todo-sem-dono`. The why of a decision stays in the ADR, which points to the code. The code does
   not cite an ADR to justify itself.

## What comes next, one PR at a time

1. App function map and `bun run prova`: opens the demo in a headless Chrome, takes screenshots
   (light and dark, desktop and phone) and flags console errors. A nightly explorer goes through all
   screens.
2. High-confidence loop in the engine: in a repository with `broto.json`, the agent runs the gates
   before opening a PR and, if they fail, fixes it on its own, with a retry limit; then calls the
   person.
3. Proofs on delivery: the review shows screenshots, video and diagram before the diff.
4. Correction becomes a rule: when the person corrects an agent, it proposes the check, not a note.
5. Trust levels per project with metrics (PRs, revert rate, gate failures). Merging without review
   only after gates and proofs are in place.
6. Scale to 50 agents: a queue with a global cap and priority, one copy of the repository per job
   and an operations panel.
7. Release explorer: on each release, an agent uses the app the way a person would and opens a fix
   PR for each problem.

## Consequences

- Fixing an old case requires lowering the ratchet in the same PR (`bun run verificar --descer`).
- A new rule with existing cases enters with `--adotar`, and its ratchet shows up in the review.
- `git grep -E` uses the system's regex: the rules avoid `\b` and classes that vary between Linux
  and Mac.
- AGENTS.md shrinks: what became a rule leaves the text and points to `broto.json`.

## Format details (December 2026)

- A gate without `segundos` has a limit of 600.
- In `arquivos`, `':!caminho'` removes the path from the count. The file rule checks versioned files
  and those still outside git that are not ignored.
- In the count, every rule appears, even with no occurrence, and a rule without a ratchet counts as
  zero. Lowering the ratchet never raises a number and drops the rule that left the contract.
- In the engine, verification stays in the server's memory, per agent: by commit, by branch and by
  patch, and is valid for 6 hours. A PR opened through the GitHub app, which cannot see the folder,
  counts as the verification of the same branch. After 3 failed verifications in the same run and
  folder, the agent calls the person.
