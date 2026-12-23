# The Dune methodology and what serves broto.chat

Research from 2026-12-17. Dune is the internal framework of the Grok Bot desktop app, created by
Lauren Tan (@poteto). It is closed: there is no code, and she herself says it is "more of a collection of
ideas and principles". What can be used are the rules and the reasoning, which she told in talks,
interviews, posts and in pstack (her skills plugin, MIT).

## Summary

broto.chat had already reached the same base on its own: the contract (`broto.json`), the ratchet, the boundaries, the
proofs, the fix that becomes a rule, the trust levels and the version explorer (ADRs 0087 to 0094)
are, almost one to one, the "process" half of Dune. What is missing is the "shape of the code" half:

1. **God files.** Grok Bot had 8 files with more than 10 thousand lines before Dune. We have
   `apps/server/src/app.ts` with 8,205 lines and 253 routes, touched by 58 of the last 200 commits.
2. **`useEffect` allowed:** 142 uses in 77 files of `apps/web/src`.
3. **Comments allowed:** about 4,200 comment lines in 374 files.
4. **Verification done by the author:** in Dune, only the verdict of an agent that did not
   write the code counts.

## The methodology on one page

**Premise.** Every contributor is an agent that sees only the files it opened, copies the closest example and
takes the shortest path that compiles. So the repository is designed so that the short path is the right one,
and so that a change that looks right from one file is right for the whole
repository.

**Order of enforcement** (her post of 2026-12-07, from strongest to weakest):

1. shape of the code: types, states impossible to represent, codemods, deleting dead code;
2. static analysis: custom lint, import boundaries, unused exports;
3. tests: integration and end to end before unit, property tests;
4. formal methods (TLA+ and Lean, in specific cases);
5. runtime: assertions, flags, canary;
6. cycle: CI gates, evals;
7. agent judgment: rules in text, skills and review, only for what nothing above solves.

**Dune's five design rules** (workshop slide, told by third parties):

1. The conventional path asks for fewer decisions than the shortcut.
2. A forbidden dependency fails on the machine, not in a text warning.
3. Every durable state has a single obvious writer.
4. New work creates isolated files instead of touching shared roots: no god file,
   central `switch` or registry that every function edits.
5. An exception is narrow, explicit and reviewed as an architecture change, never hidden in a comment.

**Dune's concrete shape:**

- two folders at the top, `electron-main` and `electron-renderer`, with no import between them (the reason: main
  process code on screen caused freezes);
- one folder per function, discovered by naming convention, and a single right way to write each thing;
- framework and product separated, and the framework never imports the product;
- `useEffect` forbidden in product code: only the framework's APIs use it;
- about 99% of comments forbidden, because the agent uses comments to justify patches.

**Process:**

- a rule is born after the same mistake appears twice;
- the lint message says what to use instead;
- a new rule on a common pattern only fails when the change adds cases (our ratchet);
- each new check is proven against a real mistake from the past;
- human review became sampling: it reads what went in, and each repeated smell becomes a refactor or
  lint;
- verification is the running app, piloted by the agent, with a map of functions from the point of view of
  whoever uses it;
- the merge requires a verifier who is not the author, with a verdict tied to the patch;
- on each version, an agent fuzzes the app and each bug becomes a PR;
- migration: change all callers and delete the old API in the same batch, with no compatibility
  layer.

**Numbers** (said by her, unaudited):

- the team does 11 thousand PRs per month with a stable revert rate of about 0.5%;
- it took more than 600 PRs to migrate Grok Bot to Dune;
- about 70% of tokens go to verification.

For comparison, broto.chat had 1 revert in 559 commits in the last 30 days.

## What we already have

| From Dune | In broto.chat |
| --- | --- |
| Lint with a message on how to fix | `regras` of `broto.json`, each with a `mensagem` |
| A rule on a common pattern only blocks new cases | `broto.catraca.json` (ADR 0087) |
| A forbidden dependency fails on the machine | `scripts/fronteiras.ts` between packages |
| A timer patch becomes lint | `timer-zero`, `checagem-desligada`, `sem-any`, `todo-sem-dono` |
| No loose prose | `markdown-fora-de-docs`, `adr-citado-no-codigo` |
| A repeated fix becomes a rule | ADR 0091 and the `adicionar_regra` tool |
| Function map and running app as proof | `docs/mapa-de-funcoes.json` and `bun run prova` (ADR 0088) |
| Agent checks before the PR | `verificar_projeto` and the `gh` gate (ADR 0089) |
| Trust ladder and revert as a metric | `confianca.nivel` and readiness in 30 days (ADR 0092) |
| One copy per job, agents in parallel | `preparar_copia` with worktree (ADR 0093) |
| Fuzz on each version | version explorer (ADR 0094) |

## What we can use, in order of return

### 1. New rules in the contract (low cost, immediate effect)

All come in with `bun run verificar --adotar <id>`: the legacy stays in the ratchet and only new code is
blocked.

- **`sem-useEffect`** in `apps/web/src` and `apps/mobile/src`, outside a folder of sanctioned hooks
  (for example `apps/web/src/ganchos/`). Before the rule, create the hooks that cover today's uses:
  subscribe to an event, load data, focus and scroll. Who concentrates the most uses: `ui/Broto.tsx` (11),
  `telas/Conversa.tsx` (7), `Casca.tsx` (6). Message: "useEffect only inside ganchos/. Use
  useEstado, useCarrega or useAssina; a hook missing? It goes in ganchos/."
- **`sem-comentario`** (adopted on 2026-12-17, 5,104 cases in 429 files in the ratchet): no new comment in
  `apps/`, `packages/` and `scripts/`, outside tests. Line comment, block, JSDoc, end of
  line and JSX. What was relevant has its own place: business rule in `docs/`, decision in an ADR,
  what must not break in a test or a `broto.json` rule. When cleaning the legacy, comments
  that hold a security reason (for example `apps/server/src/limite.ts` and `apps/server/src/scim.ts`)
  become a test before they go.
- **Extend `timer-zero`** to `requestAnimationFrame` and `requestIdleCallback`, the other ordering
  patches she cites. We have 9 `requestAnimationFrame` on the web: some are legitimate animation (the
  mascot), so the rule excludes `packages/mascote` and `ui/Broto.tsx`.
- **`arquivo-grande`**: a size rule (for example 800 lines) with a ratchet. The contract engine
  today counts pattern occurrences; counting lines needs a new `tipo` in `packages/tipos/src/contrato.ts`.

### 2. Rule proof and exceptions with a deadline (low cost, in the contract engine)

- **Every rule proves it catches a real mistake.** An `exemplo` field in each `broto.json` rule, with a
  snippet that must match and one that must not. `bun run verificar` checks both. It prevents a rule with a
  broken regex that never fires (the risk ADR 0087 already cites with `\b`).
- **Exception with a reason and an expiry.** The `EXCECOES` in `scripts/fronteiras.ts` already have `motivo`; they lack
  `ate` (date). Once expired, verification fails. The same goes for future rule exceptions.
- **Rule → who enforces it table** in AGENTS.md, as her `/correct` asks: each rule in text points
  to the check that enforces it, or is marked "judgment only".

### 3. Main and screen boundary in the desktop app (low cost)

`apps/desktop/src` mixes main process, preloads and windows in the same folder. Today the preloads only
import `electron`, which is right, but nothing guarantees it. In `scripts/fronteiras.ts`, a boundary per
file: `preload*.ts` only imports `electron` and `@broto/tipos`. Better still, separate into
`apps/desktop/src/principal/` and `apps/desktop/src/preload/`, as Dune does. The web already cannot
import the desktop.

### 4. Break up the god files (high cost, greatest return)

Dune's rule 4 ("new work creates isolated files") attacks exactly where our agents
collide the most:

| File | Lines | Commits among the last 200 |
| --- | --- | --- |
| `apps/server/src/app.ts` | 8,205 | 58 |
| `packages/tipos/src/index.ts` | 2,371 | 44 |
| `packages/motor/src/ferramentas.ts` | 3,509 | 37 |
| `apps/web/src/api.ts` | 978 | 35 |
| `packages/db/src/index.ts` | 4,631 | 28 |
| `apps/web/src/demo/servidor.ts` | 5,772 | 25 |

With 50 agents in parallel (ADR 0093), each of these is a merge conflict and wasted context. The
path:

- **Routes per folder.** `apps/server/src/rotas/<area>/*.ts`, each file exports its routes, and a
  registry discovers the files by name convention. `app.ts` only assembles. A new function does not touch
  `app.ts`.
- **Engine tools per file**, with the same registry by convention.
- **Types per domain** in `packages/tipos/src/<dominio>.ts`. It has begun: `voz.ts`, `icone.ts` and
  `computador.ts` are separate.
- **Migration as she did it:** one domain per PR, callers migrated and the old path deleted in the same
  PR, with no re-export for compatibility. Afterwards, `arquivo-grande` with a ratchet keeps it from growing
  again.

This deserves its own ADR, with the folder and registry convention.

### 5. Independent verifier at merge (medium cost, in the engine)

Today (ADR 0089) whoever verifies is the authoring agent itself. In pstack, the rule is "green CI and a bot
approving are not a verdict": the merge asks for a verifier who did not write the code. It runs the
gates again, proves the behavior in the app and audits the diff distrusting the description. And it asks for the
verdict tied to the patch, not the commit: with `git patch-id`, a clean rebase does not invalidate the
verification, and a change in content does. Proposal: level 2 of ADR 0092 now requires a
verification done by another agent, recorded in the `contrato.verificado` event.

### 6. Function map with "how to pilot" (low cost)

Her map has, for each screen, four parts: sub-functions, how to get there (from the point of view of whoever
uses it), how to pilot with the tool and gotchas. Today our `docs/mapa-de-funcoes.json` says what
each screen is. Her conventions that apply to `bun run prova` and the version explorer:

- selectors by role and `data-acao` instead of coordinates;
- wait for the screen to settle instead of sleeping;
- check the effect (the data changed on the server), not just the screenshot;
- a proof "opened, looks fine" does not count.

### 7. For the agents that run on broto (product)

broto sells the same contract for customers' projects. What can be taken:

- **Initial contract with the agent rules.** The `broto.json` born in a customer project
  already comes with the rules that apply to any codebase: no `any`, no disabled check, no zero timer,
  no loose TODO, no new comment.
- **"In your own words".** Before a long job, the agent repeats the goal in its own
  words. It is her favorite skill, and it is cheap to put in the prompt of whoever runs commands.
- **Blind evaluation of skills.** To compare prompt and skill versions of broto's agents:
  the candidate does not know it is being evaluated, the judge is from another vendor, the A/B order is inverted,
  there are at least two rounds, and adherence is checked in the trace, not in what the agent says about itself.

### 8. Use pstack directly (optional)

In Claude Code: `/plugin marketplace add cursor/plugins` and `/plugin install pstack@cursor-plugins`.
The most useful skills for us are `/correct`, `/no-comments` and `/interrogate` (different models
trying to break the diff). It is MIT and is a development tool, it does not go into the product. By the
"our own code" rule, nothing of it is copied into the repository: the ideas come in as our own rules and ADRs.

## What is not worth bringing

- **Zero planning** ("the best specification is code"): it works on a team with her culture.
  Here the ADRs are the record of the why and stay.
- **Formal methods** (TLA+, Lean): only if a case like hers shows up (notification between devices).
  The notch, with states and events, is the closest candidate, but a tested state diagram already
  covers it.
- **Third-party tools cited in the reconstruction** (dependency-cruiser, eslint-plugin-boundaries,
  anti-slop): `fronteiras.ts` and `broto.json` already do the job without a new dependency.

## Status on 2026-12-17

### What went in

| PR | What went in | ADR |
| --- | --- | --- |
| #727 | `sem-comentario`, `remendo-de-ordem`, mandatory examples on every rule, `arquivo-grande`, expiry on exceptions, preload boundary | 0159 |
| #728 | folder rules inside each app, desktop in `principal/` and `preload/`, types per domain, `.quente.ts` | 0157 |
| #729 | zero `useEffect` on the web, hooks named for what they do, no generic escape hatch | 0164 |
| #730 | server routes per folder (generated registry), server timers ended in tests | 0165 |
| #731 | independent verifier, verdict tied to `patch-id` | 0156 |
| #733 | performance measured with a ratchet, per-function piloting in the map | 0158 |
| #735, #737 | web by functions: `cliente/`, `primitivas/`, `comum/`, `ganchos/`, `funcoes/`, `casca/` | 0167 |
| #741 | tests do not dirty the temp folder or depend on the machine's disk | 0170 |

### What is missing, and why

Each item has an issue with the detail, the order and the done criterion.

- **#742, `app.ts` into routes per folder.** It still has about 8,500 lines and 268 routes. It is the root that
  collides most between parallel agents.
- **#743, old comments.** About 5,300 in the ratchet. While they exist, the neighbor of a new file still
  teaches the old pattern. Those that hold a security reason become a test before they go.
- **#744, large files.** `db/index.ts`, `ferramentas.ts`, `motor.ts`, `demo/servidor.ts` and the rest
  of `tipos/index.ts`. Same reason as `app.ts`.
- **#745, phone app.** 17 `useEffect` and the old structure, because it cannot import the
  web's hooks.
- **#746, mascot engine.** About 240 allocations per frame; the fix is in the origin repository.
- **#747, performance in CI.** The measurement only runs when someone remembers; the bundle is near the margin.
  Plus two bugs the proof found.
- **#748, verifier.** Trigger by itself, store verdicts in the database, show in the panel.
- **#749, customer projects.** Initial contract with the agent rules, mandatory examples,
  "in your own words", blind evaluation, number of rules as a metric.
- **#750, verification.** Tested state diagram of the notch and property tests on the pure logic.

## Sources

- Grok Bot launch post: https://x.com/poteto/status/2087227636590465030
- Order of enforcement in 7 levels: https://x.com/poteto/status/2130046873268334977
- Comment ban: https://x.com/poteto/status/2093151162333880463
- Review by sampling and lint: https://x.com/poteto/status/2092512896408592713
- pstack (MIT): https://github.com/cursor/plugins/tree/main/pstack
- Example verification skill: https://github.com/poteto/verification-skill-example
- AI Engineer talk: https://speakernotes.dev/video/all-code-is-slop-except-mine-lauren-tan-spacexsi-O_zcc6Xl12g
- Transcripts (unofficial compilation): https://poteto.fyi/en/interviews/
- Workshop summary: https://skills.tenten.co/en/docs/skills-atlas-lauren-tan-agent-trust
- pstack flow: https://developer.tenten.co/pstack-verification-agent-merge
- PR and comment numbers: https://xiaohu.ai/en/article/lauren-tan-agent-code-quality/
- Third-party reconstruction (the five rules): https://github.com/Dahhrk/dark-factory/blob/main/docs/dune-method.md
- Profile by Matt Van Horn: https://x.com/mvanhorn/article/2111481455906103390
