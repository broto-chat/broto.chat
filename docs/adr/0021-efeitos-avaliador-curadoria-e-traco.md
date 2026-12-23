# 0021. Effects log, evaluator, memory curation and run trace

- Status: accepted
- Date: 2026-12-10

## Context

ADR 0018 left four loose ends from the research on always-on agents (see
[research](../pesquisa/agentes-sempre-ligados.md)):
- a resume after a crash did not know whether an action had already taken effect;
- whoever did a long task also graded it;
- memory was only curated on write;
- there was no way to see why an agent ran.

## Decision

**Effects log** (`efeitos`). Every tool that writes is recorded before it runs
(run + call) and closed afterwards, with the result. On resume:
- done: the stored result goes back to the model and nothing repeats;
- failed: the stored error goes back;
- started and not closed: the action is "uncertain" and the agent is warned that it may have taken effect;
- not started, or read-only: runs now.

Before, every interrupted call became "check before repeating", even a read. Left out: an outbox
with automatic resend. Repeating an email without knowing whether it went out is worse than
asking.

**Separate evaluator.** When the plan of a task (2 items or more) is all done, a separate call
evaluates it before human review. It is the agent's model, without tools and without the session
conversation, with a skeptical instruction. It sees the plan, how each item was checked, the
journal and the last reply.
- REDO with numbers: the items go back to open and the agent continues, within the turn limit.
- APPROVED, or a reply in the wrong format: the task goes to review.
- REDO without a valid item number: nothing to act on, so it counts as a doubt and the task goes
  to review with the evaluator's reason.
- The evaluation is kept in the task comments. In the demo, with no model, it approves.

**Memory curation ("dreaming").** Once a day, for agents with 25 memories or more
(and on the "Organize" button):
- without a model, it merges the ones that repeat and keeps the most complete;
- with a model, it merges the ones that complete each other and drops the ones a newer one replaces.

The model only sees what the agent learned on its own: what a person wrote never goes to it
and is never removed because of it. The reply is read carefully: a number outside the list, an
item in two operations or a merge of a single item are ignored. Each curation goes to the audit.

**Trace.** "Details" on each run (on the agent page and in the panel beside the conversation)
shows:
- why it ran: the inbox events, or the agent that asked;
- what it did: the steps;
- what changed outside: the effects, with the uncertain ones highlighted;
- who it asked for help, the tokens and the retries.

## Consequences

- A crash in the middle of a job does not repeat an email already sent or a task already created.
- Long tasks reach the person already checked once by an outside eye.
- Memory does not grow without limit, and the ADR 0018 index stays short.
- The extra cost is one call per finished task and one per day per agent with large memory.
