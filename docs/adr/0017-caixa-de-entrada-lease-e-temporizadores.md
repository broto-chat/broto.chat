# 0017. Inbox per agent, lease between servers and timers

- Status: accepted
- Date: 2026-12-10

## Context

The engine created a run for everything that arrived. Two messages in a row became two runs. A
repeated webhook ran again. With two servers, a routine could fire twice. And a restart put back
in the queue everything that was running, even what another server was still doing. The articles
on always-on agents (see [research](../pesquisa/agentes-sempre-ligados.md)) separate who receives
from what works: a durable inbox, with deduplication and batching, and one worker per inbox.

## Decision

**Inbox** (`eventos_entrada`). Messages, webhooks, routines and task returns become events before
becoming a run.
- Optional key, unique per workspace: the same delivery does not enter twice. A message uses
  `mensagem:<id>:<agente>`. A webhook uses the delivery id the sender sends (`Idempotency-Key`,
  `X-GitHub-Delivery`, `X-Event-Id`, `webhook-id`); a repeat answers 200 with `repetido: true`. A
  routine uses `timer:<rotina>:<horário>`.
- Batch: messages wait 800 ms (`juntaMs`). Events of the same agent and place (conversation,
  thread, task, routine) become one run with a single request.
- One worker per inbox: an agent with a run queued or running makes the inbox wait. What arrives
  in the middle goes to the next run.
- Consuming is an `IMMEDIATE` transaction: two processes on the same database do not take the
  same batch.
- The event closes as done or failed when the run ends (or is stopped).

**Lease.** Taking work is an `UPDATE … RETURNING` that records the owner and the deadline (60 s).
Each process renews the lease of what it runs every 20 s and puts back in the queue what expired.
Whoever dies loses the work to another without duplicating what is still alive. Resuming uses the
same path as before ("interrupted by a restart").

**Timers.** The clock only puts events in the inbox. Advancing the next time is a conditional swap
(`proxima_em` expected): with two servers, one advances and the other gives up. "Run now" and the
webhook test become a one-off trigger, without touching the schedule.

**What goes straight through.** A person's actions on the screen that return the run (redo, start
task) and requests between agents create the run immediately; both already have their own lock.

## Consequences

- A burst of messages costs one run, not several, and the agent answers everything together.
- Webhooks can be resent by the sender without a repeated effect.
- Several processes can share the same SQLite database (same machine, WAL). Several servers on
  different machines need a shared database; the lease design is already the same.
- The inbox keeps the history of what woke each agent (`eventosEntrada`), a base for a "why did it
  run" screen.
