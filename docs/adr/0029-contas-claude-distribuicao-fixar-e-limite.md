# 0029. Multiple Claude accounts: automatic distribution, pinned account per agent and limit

- Status: proposed
- Date: 2026-12-10
- Complements [0028](0028-varias-contas-de-ia-ordem-de-uso-e-failover.md) (issue #162; design spec approved by Duda)

> Numbering: issue #162 asked for "0026", but 0026 already belongs to the visual identity (PR #64)
> and 0028 already covers AI accounts. This is the next free one. What 0028 already decided is not repeated here.

## Context

0028 defined the AI account as a record, the credential in the vault, the order and the failover.
Issue #162 asks for the multiple Claude accounts screen in Settings › AI accounts, with adding
without an apparent limit, automatic distribution and the option to pin an account per agent. Still
to settle: how a Claude account's credential enters and is stored, how broto picks the account for
each run, how pinning works, and how many accounts at most.

## Decision

**Storage (0028 applies, with these details).** An account with a key (API) stores the encrypted
key in `segredos` under the name `conta-ia:<id>` (AES-256-GCM, `cifra.ts`); the account row only
has the last 4 characters, and only when the key has 12 or more characters (a short key shows
nothing). A Claude Code login account has no key: the server creates a configuration directory per
account (`<dados>/contas-ia/<id>/`, mode 0700, files 0600) and runs `claude` with
`CLAUDE_CONFIG_DIR` pointing to it. The login happens in the person's browser, outside the model;
broto only sees whether it worked ("ready" or "access error" badge). "Re-authenticate" repeats the
login in the same directory. Removing can be undone for 10 minutes; after that, it deletes the
secret and the directory. Cleanup runs on a server timer, not only when someone opens the list.

**Automatic distribution (default).** On each run, the engine asks the server for "the account for
this agent" and receives only the id. It walks the workspace order and uses the first eligible
account: state `ativa`, of the agent's provider, with no current limit. Within the same provider
and model family, the account with the most headroom goes first (lowest usage in the 5 h window,
measured or estimated, as in 0028); a tie is broken by the order. This only reorders what the
person already turned on: it does not switch provider or model family (0028). When the run moves
to another account, the trace and the recorded effect say from which to which and why, and the
screen shows the discreet notice "switched to <nickname>".

**Pinned account per agent (optional).** In the agent sheet, "Account" has "Automatic" (default)
or an account. We store `conta_ia_id` on the agent. A pinned agent only uses that account: if it
is at the limit or invalid, the run waits or fails with a clear message, and does **not** fall back
to another (pinning is asking for exactly that). If the pinned account is removed, the agent goes
back to "Automatic" and the person is notified; if the removal is undone within the 10 minutes,
the pin comes back with it. Pinning requires permission on the agent and on the accounts
(`chaves.ia`), and the agent never chooses or changes its own account.

**Account limit.** For the person there is no limit in the screen design ("Add account" is always
visible). On the server there is a technical cap of 50 active accounts per workspace, only to keep
failover, usage and queries predictable and to block abuse. Past that: 409 with "You reached the
maximum of 50 accounts. Remove one to add another." The cap lives in `packages/config`. Raising
the cap does not require a new ADR.

## Security review (criterion 4 of #162): secrets never pass through the model

The design and what already exists on main were reviewed (#140: `apps/server/src/app.ts`,
`packages/db`). Rules that apply to the screen, the engine and the login:

1. The credential only enters through the typed field of the secret card, straight to the API.
   Never by chat message, tool parameter, memory note or agent reply.
2. The engine receives the account **id** and resolves the credential inside the server, at the
   moment of the call. The key and `CLAUDE_CONFIG_DIR` do not enter a prompt, tool result, trace,
   log, SSE event, API response or error message.
3. The agent's command environment keeps only safe variables (#42). `CLAUDE_CONFIG_DIR` only goes
   to the provider's `claude` process, never to commands the agent triggers.
4. No route returns the credential, not even for the owner. No tool (MCP bridge included) lists or
   reads accounts and values; at most nickname and state, when the person allows it.
5. Provider errors go through a filter that replaces the key (whole and the last 4) with `***`
   before saving or showing. The body of the account routes is not logged.
6. Accounts from another workspace are invisible (404, not 403). Management only with `chaves.ia`.
7. Only Claude Code login with an isolated directory: two logins never share a directory.

Findings in the current code, each becomes an issue for the owner (server/db belongs to @dev1):

- `DELETE /segredos/:nome` does not check the name against the list (`SEGREDOS`) and deletes any
  secret of the workspace, including `conta-ia:<id>`, `maquina:<id>` and the SSO one. It must accept only known names.
- Cleanup of removed accounts only runs on `GET /contas-ia`; the credential may linger past 10
  minutes. The timer is missing.
- `ultimos4` with a short key shows too much (rule above: only with 12 or more characters).
- `PATCH /contas-ia/:id` lets an `invalida` account go back to `ativa` without testing the
  credential. Reactivating must test first.
- There is no route to replace the credential (Re-authenticate) without returning it, and no account cap.

Mandatory tests in the PR of each part: the test key does not appear in log, trace, SSE, error or
API response; no route returns the value; an account from another workspace gives 404; DELETE of a
secret with an unknown name gives 400; a pinned agent does not switch accounts on hitting the limit.

## Risks and what stays with the person

- **Each provider's terms** (inherited from 0028): alternating between accounts may be restricted
  on individual plans. We do not decide that for anyone; failover between accounts of the same
  provider ships off until Enrick reads the terms. Distribution by headroom only applies with it
  on; without it, the order and the first eligible account apply.
- Losing `BROTO_SECRET` leaves the keys unreadable; the Claude Code login directories do not
  depend on it and go into the disk backup, with restricted permission.
- Login directory on disk: whoever reads the data folder reads the session. Same threat model as
  the database (ADR 0011); the folder stays outside `/api` and any served file.

## Consequences

Screen and engine follow this ADR and 0028. Front end only after the "approved design" (already
given). The credential, login and distribution PRs go through @dev6's security review.
