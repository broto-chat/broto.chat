# 0159. Code shape for agents: no comments, no ordering patches, files that do not grow and rules that prove what they say

- Status: accepted
- Date: 2026-12-17
- Related: 0087 (project contract), 0091 (a fix becomes a rule)

## Context

ADR 0087 put the "process" half of the contract in place: gates, rules with a ratchet, boundaries,
proofs. Teams that run thousands of agent PRs a month show that the "code shape"
half is missing (the research is in `docs/pesquisa/metodologia-dune.md`). The agent sees only the files it
opened, copies the nearest example and takes the shortest path that compiles. So:

- **Comments** age and become a justification for a patch. The next agent reads the comment, not
  the code, and repeats the patch with the same excuse.
- **`requestAnimationFrame` and `requestIdleCallback`** outside animation are the same ordering patch
  that `timer-zero` already blocks: they defer code to the next frame instead of fixing the cause.
- **A huge file** is a collision between parallel agents and wasted context. `apps/server/src/app.ts`
  has 9,178 lines.
- **A rule that never fires** goes unnoticed. ADR 0087 already warned that `git grep -E` uses the system
  regex, with POSIX classes like `[[:space:]]`: a pattern written thinking in JavaScript may match
  nothing, and the ratchet stays at zero forever without anyone noticing.
- **An exception with no deadline** becomes permanent. The `EXCECOES` in `scripts/fronteiras.ts` had a reason, but
  nothing forced a revisit.
- **The desktop app preloads** run in the window with access to Electron. Today they only import
  `electron`, but nothing guaranteed it.

## Decision

1. **Rule `sem-comentario`** in `broto.json`: line comment, block comment, JSDoc, end-of-line and
   JSX comments in `apps/`, `packages/` (ts, tsx and css) and `scripts/`, outside tests. What the name does not say goes
   to a better name; the business rule, to `docs/`; the decision, to an ADR; what must not
   break, to a test or a rule. Adopted with 5,305 cases in 437 files in the ratchet. In the cleanup
   of legacy code, a comment that holds a security reason becomes a test before leaving. AGENTS.md points
   to the rule instead of repeating the text.
2. **Rule `remendo-de-ordem`**: `requestAnimationFrame(` and `requestIdleCallback(` in product code
   (ts and tsx of `apps/` and `packages/`, outside tests). What is real animation is left out: the
   `packages/mascote`, the web mascot (`apps/web/src/ui/Broto.tsx`) and the mobile one
   (`apps/mobile/src/ui/Broto.tsx`, Broto's frame loop). Adopted with 9 cases in 7 files. The
   `BotaoAprovar` loop stays in the ratchet: it draws nothing, only measures the held time, and a
   timer with that time does the same.
3. **Every rule proves that it works.** Each rule gains `exemplos: { "casa": [...], "naoCasa": [...] }`,
   with at least one on each side. The proof runs in the same engine that runs the rule, never in the JavaScript regex:
   - content rule: each example becomes a one-line temporary file, and `git grep --no-index
     -nIE` with the rule's pattern says which it matched;
   - file rule (`tipo: "arquivo"`): the examples are paths; they become files in a temporary git
     repository, and the same `git ls-files` with the rule's pathspecs, followed by the same path
     filter, says which it matched. That way the proof also covers the rule's `:(exclude)`;
   - size rule (`tipo: "linhas"`): the examples are line counts; each becomes a file with
     those lines, counted by the same `git grep -c`.

   The logic is pure, in `packages/tipos/src/contrato.ts` (`comandoDaProva` builds the shell command and
   `falhasDaProva` reads the output). `bun run verificar` runs the proof of all rules in parallel before
   counting the ratchet and exits with 2 if an example does not behave as stated or if the pattern is refused
   by git. In the engine, `verificar_projeto` runs the same proof in the agent's folder.
4. **Examples are mandatory.** In broto.chat, a rule without examples invalidates the contract
   (`validaContrato` with `exigeExemplos`). In client projects there is a transition: an old rule without
   examples remains valid, and `verificar_projeto` lists the missing ones as a warning, with the format to
   follow. A rule with an example that does not behave fails in any project. `adicionar_regra` now
   requires the examples and runs the proof before saving, so every new rule is born proven and the contracts
   converge. Making it mandatory for everyone is left for its own ADR, when client contracts
   have examples.
5. **Exception with an expiry.** Each item in `EXCECOES` in `scripts/fronteiras.ts` gains `ate`, an ISO
   date (YYYY-MM-DD), valid until the end of that day. Expired or with an invalid date, the script fails saying
   which exception, the reason and what to do: fix the import or renew the date with a reason in the issue. The
   existing exception is valid until 2027-06-30. Future rule exceptions follow the same format.
6. **Preload boundary.** In `scripts/fronteiras.ts`, `SO_IMPORTA` restricts per file, besides the
   per-package table: `apps/desktop/src/preload*.ts` (outside tests) only imports `electron` and
   `@broto/tipos` (with subpaths). A relative import, `node:` or another repository package is a
   violation, even what the rest of the desktop app may import.
7. **Rule `arquivo-grande`, with a new rule type.** `tipo: "linhas"` with `limite` (no `padrao`):
   `git grep --untracked -cI -e ''` counts the lines of the pathspec files, and each file above
   the limit counts its line number as occurrences. With the ratchet, the old large file does not
   grow (one more line already makes it worse), whoever shrinks it lowers the ratchet in the same PR, and a new file above
   the limit fails because it starts from zero. Limit of 800 lines in the ts and tsx product code of `apps/`
   and `packages/`, outside tests. Adopted with 23 files, 48,403 lines in the ratchet. The rule is in
   the pure contract, in `scripts/verificar.ts` and in the engine, which use the same command.

## Consequences

- `bun run verificar` gets a bit slower: one proof per rule, in parallel.
- The total of "old occurrences" that `verificar` prints now adds up the `arquivo-grande` lines.
- Touching an old large file requires care: growing blocks the PR; shrinking requires `--descer`. New work
  goes into its own file, in its domain.
- A new rule in broto.chat comes with pattern, files, message and examples, and the diff shows what it
  catches and what it lets through.
- Left for later: `sem-useEffect` (with the hooks folder), breaking the large files by domain
  (its own ADR, with the folder and registry convention) and the independent verifier at level 2.

## Those that stay in the ratchet (#744)

#744 shrank the large files until the `arquivo-grande` ratchet was left with only three, which stay on
purpose:

- `packages/db/src/migracoes.ts`: the historical list of migrations, in order, applied by position
  (`PRAGMA user_version`). A migration that has shipped is never edited; the new one goes at the end. Breaking the list
  into files would only change where the history is read, without taking anyone out of the same place: two new
  migrations always compete for the next position, in one file or in several. The ratchet still prevents
  it from growing unnoticed, and a large new migration goes in its own file, as `MIGRACAO_ANEXOS`, `MIGRACAO_PASTAS` and
  `MIGRACAO_ZELADORIA` already do.
- `packages/mascote/src/motor/reacoes.ts`: a copy of the mascot repository's engine, checked byte for
  byte by `bun run confere:mascote` and brought in by `scripts/traz-mascote.ts`. Breaking it here would make the
  copy diverge from the original; if it is to be broken, it is in the mascot repository.
- `apps/desktop/src/principal/inicio/main.ts`: the desktop app main process. The window,
  tray, startup and notch live in module variables that several registrations (`ipcMain`, `app.on`,
  the menu) read and swap. Taking parts of it to other files requires replacing that state with an object
  passed along, which changes the code and not just the place, and the packaged app (Mac, Windows and Linux)
  has no automatic proof that checks the result. Left for its own PR, with the app open on the three
  platforms.

## Those that stay in the sem-comentario ratchet (#743)

#743 cleaned the old comments: what the name did not say became a name, the business rule went to
`docs/`, the decision to the area's ADR, and what held a security reason became a test before leaving.
Three groups stay in the ratchet, on purpose:

- **The copied mascot engine** (`packages/mascote/src/motor/`): a byte-for-byte copy of the mascot
  repository, checked by `bun run confere:mascote` and brought in by `scripts/traz-mascote.ts`. Removing the
  comments here would make the copy diverge from the original. They go away when the cleanup comes from the source
  repository, together with the #746 fix, and the ratchet goes down in the PR that brings the engine again.
- **`biome-ignore` directives** (in the web components, in `molde.css`, in the server's `loginClaude.ts`
  and in the engine's `conteudoDeFora.ts`): they are not comments, they are an instruction to the lint. In `.ts` and `.tsx`
  the `checagem-desligada` rule already tracks them with its own ratchet; the one in `molde.css` is only in this one.
  They go away when the cause of each one is
  fixed (the component gets the semantic element, the regex changes), not by this rule.
- **The directive `/// <reference types="expo/types" />`** in `apps/mobile/expo-env.d.ts`: it is how Expo
  links its types to the app, and the file is generated by Expo.

Shebangs (`#!/usr/bin/env bun`) do not match the rule and stay. A new file still starts from zero:
a new directive also counts, and whoever needs one answers for it in the PR.

## Update: `adicionar_regra` also creates the lines rule (12/21/2026, #749)

`adicionar_regra` accepts `tipo: "linhas"` with `limite` (no `padrao`), like `arquivo-grande`.
The examples are line counts (`casa` above the limit, `naoCasa` up to it; text with a number
also works, because the tool schema has a single list of strings) and go through the same proof
before saving. Files that already exceed the limit enter the ratchet with their line count
each: they do not grow, and whoever shrinks them lowers the ratchet. The agent is told how many files exceed the
limit and how many lines went into the ratchet.
