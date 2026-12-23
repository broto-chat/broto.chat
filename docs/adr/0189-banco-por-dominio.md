# 0189. The Database by domain: one class per area in `packages/db/src/dominios/`

Date: 2026-12-18 · Status: accepted (follows ADRs 0087, 0159 and 0165)

## Context

`packages/db/src/index.ts` had about 5,100 lines: the whole `Banco` class, with more than 300
methods, and the row converters. Like the server's `app.ts` (ADR 0165), it was the root every agent
edited to add a query, and the `arquivo-grande` ratchet (ADR 0159) only kept it from growing.
Callers (server, engine, tests) use `db.metodo(...)` in thousands of places; changing that way of
calling was not on the table.

## Decision

- **One class per domain** in `packages/db/src/dominios/<area>.ts` (people, sso, team, push,
  agents, conversations, meetings, scheduled, runs, summaries, management, approvals, deliveries,
  skills, cards, recordings, machines, vault, integrations, audit). Each extends `BaseBanco`
  (`base.ts`: the connection, the migrations, `um`, `todos`, `roda` and the two static copy
  methods), and the row converters live in `linhas.ts`.
- **`Banco` is assembled in `index.ts`:** the methods of each domain are copied to the prototype of
  a class that extends `BaseBanco`, and the `Banco` type is the intersection of `BaseBanco` with
  the domains. `new Banco(caminho)`, `Banco.copiaDe(...)` and `db.metodo(...)` stay the same.
- **A method that calls another domain declares `this: Banco`.** Inside the domain, `this` only
  knows its own class and the base; the `this` parameter tells TypeScript that, at run time, the
  object is the whole `Banco`. It disappears in JavaScript and does not change the caller.
- **A new query goes in the file of its domain**; a new domain is a new file and a line in the
  `DOMINIOS` list of `index.ts`.

## The why that was in the code comments

- The database opens in WAL with foreign keys; only the owner reads the file and the WAL helpers (#137).
- The secret in the routines' webhook address is never kept as text: the hash is stored, and on
  startup old plain-text secrets become hashes (the old URL keeps working). The secret comes back
  only once, on create or rotate.
- The job queue puts first a request in a conversation, then a board task, then a routine, trigger
  and background; within each group, the oldest. Taking the next job is atomic (one worker wins,
  never two for the same agent at once), with a lease that expires if the worker dies; a live
  worker renews the lease, and a run stopped on purpose (disk almost full) goes back to the queue
  as if the worker had dropped.
- The version of an approval request is the fingerprint of what the person sees and what will run:
  if the request changes, a decision given on the old version does not apply (#533). A run that was
  waiting only goes back to the queue if it was still waiting, so two decisions do not queue the
  same run twice.
- TOTP: spending a step only records if it is after the last one accepted, atomically; a new or
  disabled secret resets the step. A session's use is marked at most once per minute.
- Sessions and tokens appear by the start of the hash, never by the token.
- SSO: the account created by SSO or SCIM is `dona` and never goes back to false; the same
  identity does not sit in two accounts; two workspaces that prove the same domain at the same time
  go to the first, through the unique index (#712).
- Deleting the account (LGPD, #635): what has a foreign key goes away by cascade; what keeps only
  the person's id without a key (recordings, cards, card actions, scopes) is cleaned by hand.
  Messages and trail keep the loose id.
- Each team is born with a symbol of its own, never the Broto, so the workspace list stays readable.
- `copiaDe` opens the database read-only and does `VACUUM INTO`, without migrating or writing (the
  VPS nightly copy, with the server on, #456), and fails if the source does not exist instead of
  creating an empty database. `defineEstadoNoArquivo` writes the state without opening the `Banco`.
- Reducing the scope of a conversation (#294) remembers the previous one, for undo; with no read,
  the most restrictive applies.
- A scheduled message only changes state if it is still in the earlier state: with two servers,
  only one sends. The routine only advances if nobody advanced before.
- The effect of a tool that writes is noted before running; on resume, it returns what was noted.
  An inbox event with a repeated key returns what already exists.
- A management proposal is decided by conditional swap: two clicks do not apply twice.
- A card action runs only once per pair; repeating returns the first result, in a transaction. A
  proposed skill is used by no agent; approving a recording keeps only the skill and deletes the
  raw material in the same transaction; expired ones are deleted before every read.
- Brain search weighs title 6, summary and markers 3, body 1 (BM25); it tries all the words and,
  with no result, any one. Changing the content of a page counts as a revision.
- The machine token only exists at creation time; the database keeps the hash. The vault and the
  secrets already arrive encrypted and only leave encrypted. The AI account credential lives in
  `segredos`; removing an account can be undone, and the credential is only deleted afterwards.
- Who started an audit action is decided on the server, never by what the model writes, and only
  what exists in the workspace counts.

## Consequences

- `index.ts` has about 80 lines; no domain goes over 400.
- A domain method passed loose as a function (`const f = db.metodo`) loses the `this`, as it already did before.
