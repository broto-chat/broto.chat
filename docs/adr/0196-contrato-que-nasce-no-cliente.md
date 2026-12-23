# 0196. A contract born in a client project already comes with the rules of any codebase

- Status: accepted (point 3 amended by 0208: gates come from the project's own passing scripts)
- Date: 2026-12-21
- Related: 0087 (project contract), 0091 (a fix becomes a rule), 0159 (shape of the code)

## Context

In a client project, `broto.json` is born when an agent uses `adicionar_regra` for the first
time (ADR 0091). Until now it was born empty, with only the requested rule. What made broto.chat
trustworthy for many agents (no `any`, no disabled checks, no `setTimeout` with 0, no loose TODO,
no loose `console.log`, no new comment) holds in any codebase, and the client
would have to discover each one alone, one fix at a time.

## Decision

1. **The contract is born with the rules of any codebase.** When `adicionar_regra` creates `broto.json`,
   it already brings, besides the requested rule, the rules of `regrasIniciais` (`packages/tipos/src/contratoInicial.ts`),
   each with pattern, files, a message on how to fix and examples. A contract that already exists does not change.
2. **Adapted to the project's language.** The engine lists the file extensions of the repository
   (`git ls-files`, versioned and not yet in git) and only the rule that understands that language goes in:
   - TypeScript: all six (`sem-any`, `checagem-desligada`, `timer-zero`, `console-solto`,
     `todo-sem-dono`, `sem-comentario`).
   - JavaScript: the same, without `sem-any`.
   - Python, Ruby and Go: `checagem-desligada` (with `type: ignore`, `noqa`, `pylint: disable`,
     `rubocop:disable` and `nolint`) and `todo-sem-dono`.
   - Rust, Java, Kotlin, Swift, C#, C, C++, Scala, Dart and PHP: `todo-sem-dono`.

   Tests stay out of the shape rules (`*.test.*`, `*.spec.*`, `*_test.*`, `test_*.py`), and
   `console-solto` leaves out `scripts/` and `bin/`, where printing is the job. In the other
   languages, `sem-comentario` does not go in by default: directives such as `//go:build`, `#!` and `# -*- coding`
   are a comment to the regex and not to the compiler. The agent adds the language's rule with
   `adicionar_regra`, with examples that cover the directives, when the person asks.
3. **It does not break the project on day one.** Every rule that is born enters with the ratchet adopting what
   already exists, like `--adotar` (0087): only a new case blocks, and a new file starts from zero. Before
   writing, the engine runs the proof of each rule's examples in the agent's git; one that does not prove what
   it says there (a git with another regex) stays out, and the agent is told which. No gate is born: Broto
   does not guess how the project tests.
4. **Automatic at birth, approved in the PR.** The alternative was for the agent to offer the rules and the
   person to approve beforehand. We chose automatic because the birth of the contract is already a decision of the
   person (they asked to turn it into a rule, and `adicionar_regra` is high risk), because the contract and the
   ratchet arrive in a PR the person reviews (at levels 0 and 1 they are the one merging, and a contract
   file never merges by itself, 0092), and because with the ratchet nothing that already exists breaks. Offering
   would be one more question, with an almost always yes answer, and agents tend to skip the offer. The
   agent says in the reply which rules came and how many old cases were adopted; removing one is
   deleting the rule in the PR.

## Consequences

- The first contract PR of a client gets bigger: six rules and a ratchet with today's cases.
- The base rules and broto.chat's are similar, but not equal: the ones here know the monorepo's folders;
  the base ones know only extensions.
- A new language goes in `EXTENSOES` and in the rule's mold, with examples, and the test runs the proof of
  all of them in the real git.
