# 0191. The `Motor` in parts: a chain of classes in `packages/motor/src/motor/`

Date: 12/18/2026 · Status: accepted (follows ADRs 0087, 0159, 0189 and 0190)

## Context

`packages/motor/src/motor.ts` had about 3,600 lines: the whole `Motor` class (queue, decisions,
agent context, the round, the outcome, routines, watches, delegations) and its helpers. Like the
`Banco` (ADR 0189), callers use `motor.metodo(...)` and `new Motor(...)`, and that does not change.
The difference from the `Banco` is that the `Motor` has state (fields) and many private methods that
call each other across the parts.

## Decision

- **A chain of abstract classes**, one part per file in `packages/motor/src/motor/`, each extending
  the previous one: `base.ts` (fields, constructor, queue and inbox, disk lock, `depois`),
  `contexto.ts` (provider, usage and ceilings, the agent's system), `memoria.ts` (curation),
  `controle.ts` (stop, decide approval requests, delegations), `desfecho.ts` (verifier, post, long
  task), `preparo.ts` (attachments, first turn, wait before starting), `vigias.ts`, `rotinas.ts`,
  `roda.ts` (a run's round) and `fila.ts` (consume events and process). The `Motor` in `motor.ts`
  extends the last and only adds `encerra`.
- **The caller comes after the callee.** The chain order follows the call graph; the only way back
  (`enfileira`, in the base, calls `processa`, which is in `fila.ts`) is an abstract method in the
  base. This way members stay `protected` (they were `private`), with no `this:` and no extra
  public methods.
- **Helpers outside the class** go to the file of the part that uses them; those used by more than
  one part go to `motor/comum.ts`. Callers import from the new file.
- `roda` is a single method of about 730 lines and stayed whole in `roda.ts`: breaking it would
  mean changing the code, not moving it.

## The why that was in the code comments

- **Queue and inbox.** An event with a key does not enter twice (repeated webhook, routine seen by
  two servers); messages wait a little (default 800 ms) so back-to-back ones become one run. Ready
  events become one batch per agent and place, in one transaction, so two servers do not take the
  same batch; an agent with work running waits. A repeated alert from the same source becomes a
  summary, and there is a ceiling of jobs per agent in the window (#534); what the person asked for
  stays in the inbox and they are told once. A local model runs few runs together (ADR 0005), and
  leaving by abort does not use up another's turn. The lease identifies the process (machine, pid
  and draw) and expires in 60 s without renewal.
- **Disk lock.** It locks before a write fails halfway: it stops what is running, returns it to the
  queue (the return resumes from history) and starts nothing; when locked, not even events become
  runs, and routine, deadline, watch and curation wait. Calling again does nothing. `depois` does
  not hold the process, does not run after `encerra()`, and an error is recorded instead of
  bringing the process down.
- **Decisions.** The decision is tied to the request and to the version the person saw (#533); a
  resolved request, a missing one or an old version changes nothing and stays in the trail as
  `aprovacao.ignorada`. Two simultaneous decisions give only one. An action that cannot be undone
  is only approved while holding. A decision that arrives after the agent gave up waiting wakes the
  agent in the same conversation. Stopping everything without confirming only says what it would
  stop; stopping again changes nothing. An approval request nobody decides in time expires and the
  run continues as refused; "take over my screen" waits for the person.
- **Agent context.** The language is that of whoever looks after the agent. The month's spend counts
  a model with no price as zero for the workspace and at the most expensive on the table for the
  person, so the limit does not count as zero; the 80% and limit warning goes out once per month
  and per person. An OpenAI-compatible account address coming from the vault goes through the safe
  lookup (#1018); only the one from the server environment or `CONTAS_IA_REDE_PRIVADA` opens the
  internal network. With the team's GitHub connected, every agent knows it serves git and gh (ADR
  0062). Without command access, the agent says so and who grants it. When machine, GitHub or AI
  account stop for everyone, it is a single incident, not seven agents asking for the same thing.
  A small memory goes whole; a large one, the most recent, and the rest through search. Without a
  desktop, the browser runs windowless and the agent does not hear "computer with a screen". What
  the server has is checked again every 10 minutes; without a machine, the agent installs in its
  own folder without asking permission. The shared folder (ADR 0083) appears as `compartilhada/`.
- **First turn and attachments.** The first turn carries what changes in each run, and the system
  stays stable for the provider's cache. In a task, the session starts from the plan and the diary.
  Attachments and colleagues' deliveries (up to 100 MB, only from the author's folder) go to
  `recebidos/`; a vanished file leaves the line and the agent sees it did not arrive; a machine that
  is off or a large file leaves the attachment on the server. The summary of a long conversation
  runs off the reply path.
- **Before starting.** An AI account at its limit with a return time: the run waits in the queue
  and whoever asked reads a single notice; automatic work with the machine out waits quietly; too
  much background enters gradually. A paused agent or one without budget does not start, but an
  approval already given continues.
- **The round.** The conversation's reductions apply (#561), and if they cannot be read nothing
  passes. The conversation screen uses the same access calculation as the run (`escopoDoMotor`), so
  it never shows an access the round will not have. With too many tools, the connectors' are
  deferred and the model finds them through search (ADR 0041), which only looks at the already
  filtered kit; app name and description enter as data (#526). What writes is noted before running
  and is not repeated on a resume; what comes from outside goes clean and wrapped as data. Whoever
  runs locally never falls back to the cloud (ADR 0028), and Claude Code counts as cloud; the
  fallback account comes only from the fallback item, validated by the server. Anthropic receives
  all the tools with the deferred ones marked, so the cache holds. Providers with their own program
  use Broto's tools through the MCP bridge, and commands always go through Broto (ADR 0085). A
  transient error retries on the same provider; a timeout overrun does not retry there and goes to
  the fallback or the queue; a limit with a return time waits in the queue; a disconnected account
  checks again every 2 minutes for up to half an hour. The program's output never goes to the
  conversation, but the owner finds the reason in the error report. A run can take up to 3 h in the
  background; in the conversation, the usual limit.
- **Outcome.** The verifier sees the request and the action, never what the tools returned.
  Consecutive approval requests from the bridge enter the same message. An agent woken by a
  colleague, a return or a watch may stay quiet when nothing changed, and "still stopped" goes out
  once in 3 hours; a colleague's request that waits for an answer always answers. The chain of
  agents has a limit with no person, and two agents do not exchange more than 8 calls in 30
  minutes. An agent that promises to come back and schedules nothing gets the return scheduled. An
  empty reply does not become a blank bubble. In a task, an open item makes the agent come back on
  its own up to the limit; a finished plan goes through a separate evaluator; a task waiting on
  someone or on a background job stays in progress, instead of falling into review with nothing done.
- **Memory.** Curation merges repeats and removes what was replaced, only in what the agent
  learned; a memory about a person never goes out for one of the agent's. One agent at a time.
- **Routines and watches.** The trigger has a key and does not run twice; advancing the next time
  is a conditional swap between servers. The webhook body is data, never instruction. A process
  crash stays in the trail and only shows in the conversation when a person is waiting, once. The
  watch wakes only once; a machine that is off checks later; process output goes masked or does not go.
- **Delegations.** Locks against cycles, repetition and long chains; work agreed for a channel
  happens there.

## Consequences

- `motor.ts` has 13 lines; the largest file is `roda.ts` (about 760), followed by `contexto.ts`
  (about 520).
- A new method goes in the part that uses it; if it calls a part that comes later in the chain,
  its part moves or it gets an abstract method in the base.

## Team management in `gestao/` (#744)

`packages/motor/src/gestao.ts` (about 970 lines) moved to `packages/motor/src/gestao/`:
`confere.ts` (the hooks, who answers and whether it can be applied), `aplica.ts` (apply an item to
the database) and `desfaz.ts`. The why of the comments that left:

- It is the same path for the principal agent, for an approved proposal and for undo from the
  screen: it checks the permission of whoever answers for the change, applies, records before and
  after in the history and logs in the audit. A secret never passes through here: vault value, app
  token and server address only change on screen, by a person; deleting a machine in the cloud too.
- Nobody gives what they do not have, and the owner role does not pass through management. Giving
  team management to another agent asks for the same as changing the settings. Whoever looks after
  an agent changes it without "edit agents"; whoever leads a sector (or covers for whoever leads)
  changes it without "organize the team"; in a channel, its exceptions apply above the default.
- A new agent is born with its Broto (least used color, hat and face drawn, as on screen), and
  whoever programs or tests is born with the terminal. A local-only agent can only be changed by a
  person (ADR 0028). Access and autonomy merge with what already exists.
- Undo asks for the same permission as doing and also does not give what whoever undoes does not
  have. A created agent goes to the archive; a created routine, role or sector is deleted; an
  invitation not accepted is canceled; whoever left returns with the same roles and sectors; a
  deleted vault, app and machine do not come back. If the same field changed again afterwards, it
  asks to undo the newer one first.
