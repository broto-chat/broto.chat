# Notes for coding agents

> Rename note (2026-12-10, #41): the product's main agent, formerly called Lia, is now called Seiva, so it is not confused with Lia from the development team. The history below was kept as it was.

Read before touching anything. It applies to any agent (Claude Code, Codex, etc.).

## Commands

`bun install` · `bun run dev` · `bun test` · `bun run typecheck` · `bun run lint` · `bun run verificar`. Before finishing: `bun run verificar --portoes` must pass (it runs lint, types, tests, boundaries and secrets, plus the rules).

## How we fix things (the project contract, ADR 0087)

The `broto.json` at the root is the contract: gates that define "done" and rules that always run, with a ratchet (the number of old cases only goes down; a new file starts at zero). The contract files and keys are in English (`gates`, `rules`, `broto.ratchet.json`, `broto.performance.json`; ADR 0244); the old Portuguese names are still read in customers' projects. The order of investment is: code and checks, then verification (proofs running), then a little text, and human review last.

- **A fix becomes a check.** Got the same fix twice? It becomes a rule in `broto.json` (pattern, files and the message on how to fix) or disappears for good through a better API. It does not become one more line here.
- **Cleaned up an old case?** Run `bun run verificar --descer` and send `broto.ratchet.json` in the same PR.
- **New rule on code that already has cases:** `bun run verificar --adotar <id>`. Its ratchet shows up in the diff.
- **A changed screen gets a proof.** `bun run prova --funcao <id>` takes the screenshots (light and dark, desktop and phone) and flags console errors. A new screen goes into `docs/mapa-de-funcoes.json`, the shared vocabulary: call each screen by the name there.
- **No markdown or note nobody asked for, and no comments in the code** (rule `no-comment`). The why goes in the ADR; the code does not cite an ADR to justify itself.
- **Do not work around the cause** (setTimeout with 0, turning off lint or typecheck, any). The next agent copies the workaround.

## Rules

- **English everywhere (ADR 0199):** interface (with i18n, English default and `pt-BR` as a translation), documents, ADRs and new code. The same goes for everything written on GitHub: titles, descriptions and comments of issues and PRs, reviews, labels and release notes. With outside contributors, be short and welcoming, and do not hand them internal team rules. Migrating what is still in Portuguese goes in small PRs; until it is done, names inside a package stay consistent with each other.
- **Style:** 2 spaces, single quotes, no semicolons (Biome).
- **Environment variables only in `packages/config`** (rule `env-only-in-config`).
- **Colors and fonts only from `packages/tokens`** (rule `color-only-by-token`). Gold is never a text color on a light background.
- **Tests with no network and no external database.**
- **One architecture decision = one ADR** in `docs/adr/`, numbered, never deleted (replaced by another).
- **Short commits**, in the format `type(scope): what changed` (feat, fix, chore, docs, test, refactor, ci).
- **Our own components on every screen** (rule `native-control`).
- **Text the way broto writes:** short, direct, no em dash (rule `no-em-dash`), at most one question at a time. An agent has a person's name (Lia, Tutu, Max); the job title goes in "role". See `docs/marca-e-escrita.md`.
- **Our own code.** Competitors are an experience reference, never a source of code or files. Commits and PRs do not name competitors.
- **Authorship:** everything the team sends to GitHub (commits and PRs) carries Claude's co-author, and only that (`Co-Authored-By: Claude ...`). No agent name as author or co-author. Do not rewrite old history. A PR from a fork does not need the co-author line; if a commit has one, it can only be Claude. CI checks this and the format of the PR title and of each commit (`bun scripts/pr-rules.ts`, step "regras do PR").
- **Test the flow, not just the tests:** paths in `docs/como-testar.md`. Never type someone's password.

## Boundaries between packages

Each app or package only imports what is on its row. CI checks it with `bun scripts/boundaries.ts`.

| Who | May import |
| --- | --- |
| `packages/types`, `packages/tokens` | nothing from the repository |
| `packages/mascot` | types (the copied mascot engine and the Broto behavior) |
| `packages/config` | types |
| `packages/db` | types, config |
| `packages/engine` | types, config, db |
| `apps/server` | types, config, db, engine, tokens |
| `apps/web` | types, tokens, mascot (never server, db, engine or config) |
| `apps/mobile` | types, tokens, mascot (the phone app talks to the server only through the API) |
| `apps/desktop`, `apps/machine` | types, config |
| `apps/broto` | machine, types, config |

A package never imports an app. Reading `package.json` (version) is allowed anywhere. An exception only with a reason and an issue, in the script's `EXCEPTIONS` list.

Inside an app, the folder says what the file may import (`FOLDER_RULES` in the same script, with a ratchet in `broto.boundaries.json`; ADR 0157): a function does not import another function, a primitive does not import a client or a function, `common/` (what more than one function uses) does not import a function, the shell only finds functions through the generated list (`bun run funcoes`), the desktop app's main process does not import the preload, and a domain file of the types does not import `index.ts`. Cleaned up an old case? `bun scripts/boundaries.ts --descer`.

A new dependency needs a license compatible with AGPL-3.0 (`bun scripts/licenses.ts`) and a justification in the issue.

Dependabot PRs (`.github/dependabot.yml`): every Monday, one grouped PR with the minor and patch updates of `bun.lock` (major is left out and goes up by hand, with an issue), one with the GitHub actions and, monthly, the Docker image one. A new version only comes in after a few days published (7 for Bun, 3 for actions and Docker); a vulnerability fix does not wait. They follow the flow of any PR: all CI green (test, typecheck, lint, audit and licenses), QA checks the release notes of what went up and squashes. If something breaks, the PR stays closed and becomes an issue for the area owner.

## Where to read first

- `docs/produto.md`: principles, colors by role, screen structure and the living Broto.
- `docs/marca-e-escrita.md`: the brand, the mascot and how the product writes.
- `docs/como-testar.md`: from the automatic test to the desktop app.
- `docs/adr/`: the why of each decision.
- `docs/pesquisa/`: competitors and always-on agents.
- `docs/conectores.md`: before adding or changing a catalog app.
