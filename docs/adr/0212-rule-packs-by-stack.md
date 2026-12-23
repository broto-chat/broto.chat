# 0212. Rule packs by stack in the client contract: file size on, React offered

- Status: accepted
- Date: 2026-12-23
- Related: 0159 (shape of the code), 0196 (contract born in a client project), 0208 (gates from the project's scripts), 0209 (contract proposed once)

## Context

Two of broto.chat's own rules made the biggest difference for many agents on one codebase and are
not tied to its folders: `arquivo-grande` (no file over 800 lines, ADR 0159) and `sem-useeffect`
(effects only in named hooks). The first holds for any language. The second is only for React and
carries an opinion about how the project is organized: effects move to named hooks in a `hooks/`
folder, which the project may not have yet.

## Decision

1. **Packs are chosen by the detected stack** (`packages/tipos/src/rulePacks.ts`): the languages
   from the file extensions (0196) and React from `package.json` dependencies. `file-size` fits any
   language with code; `react` fits a project that depends on `react` and has JS or TS files.
   Each pack is a rule with examples, proven by the same engine in the agent's copy before it is
   written, and the ratchet adopts today's cases.
2. **`file-size` is on by default.** It has no opinion on the architecture, it only says a file does
   not grow past 800 lines, and with the ratchet an old big file only has to stop growing. The same
   reasoning as 0196 point 4 applies: the contract PR is the question.
3. **`react` is offered, not on.** It asks the team to adopt a convention (named hooks in `hooks/`),
   which is a choice the person makes, not a default broto makes for them. `propose_contract` says
   which packs fit and were left out, with how many cases the ratchet would adopt today, and the agent
   lists them in the contract PR description. To enable one, the person asks and the agent runs
   `propose_contract` with `packs: ["react"]` on the same branch, or later on a contract that
   already exists.
4. `adicionar_regra`, when it creates the contract, brings the default packs and reports the offered
   ones in the same way.

## Consequences

- The first contract PR of any project has one more rule and, if it has big files, their line counts
  in the ratchet.
- The React rule in a client project differs from broto.chat's: it only knows `hooks/` folders, not
  this monorepo's hook names.
- A new pack is one more entry in `rulePacks.ts` with examples; the test proves every pack in the
  real git.
