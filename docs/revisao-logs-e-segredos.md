# Review of logs and errors: secrets out of the record (#224)

Date: 2026-12-13. Scope: everything that writes to `console.*` in the server, the engine, the machine and the database. Basis: ADR 0011 and `packages/types/src/safeLog.ts`.

## What exists

- Redaction: `redact`, `describeError`, `argsWithoutSecret` and `urlWithoutSecret` (tests in `packages/types/src/safeLog.test.ts`).
  - `redact` replaces with `[oculto]`: address user and password, `Bearer` and `Basic`, `key=value` with a sensitive name, personal token `brt_`, machine token `bm_` and provider keys by known prefix. Everything that goes to `console.error` passes through it.
  - `urlWithoutSecret` (connection audit): removes user and password, hides path segments that look like a token (20 or more characters, with letters and digits) and the value of every parameter; the parameter name stays, also passed through `redact`.
  - `argsWithoutSecret` (command audit): hides the value after a sensitive option (`--token x`, `--access-token=x`) and after a sensitive `KEY=value`.
  - Everything runs in linear time on long input: the address scheme only starts at the beginning of a word, and the option name is split at the first `=` and tested separately, with no regex with adjacent quantifiers (CodeQL flagged quadratic backtracking in an earlier version).
- Structured server log with sensitive fields as `[oculto]` and path without trigger, invitation and MCP token (`docs/observabilidade.md`).
- AI account error: the provider's raw text only goes to the log, through `redact`; in the chat only the short message goes.
- CI: `bun audit --audit-level=high` fails on a known high vulnerability (job `auditoria`).

## What I found (22 `console.*` calls reviewed)

- `packages/engine/src/engine.ts` (queue and delayed task): wrote raw `e.message`. Now they go through `describeError`.
- `apps/machine/src/main.ts`: the machine `log` wrote the raw message. Now it goes through `redact`.
- The rest are fixed text, port, data path or already go through redaction.

## Lock

`scripts/logsWithoutSecrets.test.ts` scans server, engine, machine and database: `console.*` with built text (`${...}`, `.message`, raw error) without redaction fails `bun test`. Without the fix above the test fails on the three lines; with it, it passes.

## Left out of this review

Vault, sessions and permissions were already reviewed PR by PR (SSO and SCIM in #688, #709 and #708; inbox scope in #277; SSE in #257). A dedicated vault audit remains open in #224.
