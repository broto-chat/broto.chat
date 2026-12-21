# 0176. Housekeeping: the model checks whether the task was replaced, and the team gets the weekly summary

- Status: accepted
- Date: 2026-12-17
- Related: 0169 (housekeeping), 0173 (housekeeping cleans up space)

## Context

Housekeeping asks a person what to do with a stalled or forgotten task (ADR 0169). Often the answer is
on the board itself: the work changed direction and continued in another task, and the old one was
left behind. The person had to find that out alone before deciding. And what housekeeping did during
the week only showed up for whoever opened the Organization screen.

## Decision

**Model judgment, only at the moment of asking.** When the question about a stalled or forgotten task
is really going out, housekeeping makes a single call to the caretaker's model, with no tools and low
effort. It sends:

- the stalled task (number, state, title, start of the description and the last diary entry);
- the other tasks on the board created from the day before it and touched in the last month, up to 30.

The model answers in JSON whether one of them took the stalled task's place and why. The answer only
counts if the number is among the candidates. When in doubt, the prompt says to answer no.

With a valid judgment, the person's question gains the sentence "It looks like #14 (title) took its
place: the reason. If so, discontinuing removes this one from the board". **The decision remains the
person's**, with the same three options and applied in code (ADR 0169). The model only brings context,
and a wrong guess changes nothing on the board. With no valid answer, no candidates or with the
caretaker in demo mode, the question goes out as before. The call happens once per question, never on
every pass.

**Deleted task.** The finding for a task that no longer exists is marked resolved on the next pass,
instead of waiting forever.

**Weekly summary, no model.** A week after the last summary (or after the caretaker joined the team),
Zeca sends a direct message, written by code, to whoever looks after it. It carries:

- what housekeeping cleaned up on its own (copies, branches, clones and their space, archived
  folders);
- the team's decisions (continue, discontinue, later);
- how many cases await a decision and how many are with the agents.

Everything comes from the `zeladoria.*` audit and the open findings. A week with nothing cleaned,
decided or open generates no message. The send goes into the audit (`zeladoria.resumo`), and the
following week is counted from it, so restarting the server does not repeat the summary.

## Consequences

- Whoever decides on a stalled task sees, in the same question, whether the board already has its
  replacement.
- The model runs once per task question, with a short text. The rest of housekeeping still runs
  without a model.
- Whoever looks after the team knows, once a week, what was tidied up without opening the screen.
