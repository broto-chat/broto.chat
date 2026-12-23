# 0208. A client contract is born with the gates the project already has

- Status: accepted
- Date: 2026-12-23
- Related: 0087 (project contract), 0091 (a fix becomes a rule), 0196 (contract born in a client project; this amends its point 3)

## Context

ADR 0196 made a client contract born with the rules of any codebase, but with no gate: "Broto does not
guess how the project tests". Without gates, `verificar_projeto` only checks patterns, a level 2 or 3
merge is refused ("the contract has no gates") and the agent is told to "run the project tests" with
no record that it did. Most projects already say how they are checked: a `lint` or `test` script in
`package.json`, `pytest` and `ruff` in `pyproject.toml`, `go test`, `cargo test`, a `make test` target.
Reading those is not guessing.

## Decision

1. **Candidates come only from the project's own files.** `package.json` scripts `lint`,
   `typecheck` (or `type-check`, `types`, `tsc`), `test` and `check`, run with the package manager of
   the lockfile (`bun.lock`, `pnpm-lock.yaml`, `yarn.lock`, else npm); `ruff check .` and `pytest` when
   `pyproject.toml` names them (through `uv run` or `poetry run` when that lockfile is there);
   `go vet ./...` and `go test ./...` with `go.mod`; `cargo clippy` and `cargo test` with
   `Cargo.toml`; `make lint` and `make test` when the Makefile has the target. A script in watch mode
   and npm's "no test specified" placeholder are not candidates.
2. **Only what passes today becomes a gate.** The engine runs each candidate in the agent's copy,
   through the same command runner and heavy-command brake as any build or test, with the gate's time
   limit (300 s lint, 600 s types, 900 s tests). What exits 0 goes into `portoes`; what fails or times
   out stays out and the agent is told which and why (last lines of the output), so the person can fix
   it or install what was missing and propose again. Nothing breaks on day one.
3. **Where it happens.** When `adicionar_regra` creates `broto.json`, and in the new tool
   `propose_contract`: without a contract it creates one (the rules of 0196 plus the gates), with a
   contract it only adds the passing scripts that are not gates yet (same name or same command). It
   never removes or changes a gate. Either way the result goes in the contract PR the person reviews
   (0092: a contract file never merges by itself).
4. **0196 point 3 now reads:** no gate is guessed; a gate is born only from a script the project
   already has and that passes in the agent's copy.

## Consequences

- Proposing a contract can take minutes: the test suite runs once. The brake keeps it from piling up
  with other heavy commands on the machine.
- A test that passes only by luck today can become a gate; the person sees it in the PR and removes it.
- A project whose checks need setup the agent does not have (a database, a secret) gets those gates
  left out with the reason, instead of a red contract.
- A new ecosystem is one more function in `packages/motor/src/projectGates.ts` with its test.
