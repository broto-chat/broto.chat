# 0150. A sturdier team: the PM moves the board, a reconnecting account takes no one down, a call beats "always" and a quiet crash

Date: 17/12/2026 · Status: accepted

## Context

The second round of the broto.chat team on the Mac (17/12/2026) showed four frictions:

- The PM did the triage in a minute with `ver_quadro`, but could not change state or owner. She handed the list to the person to move by hand.
- The person reconnected the Claude account right when the PM called 4 devs. The account left and came back within seconds, but the 7 runs of that moment failed with "account disconnected", posted 7 error bubbles in the channel and the devs stopped.
- A message that tagged only the PM and Seiva woke 13 agents: in #tarefas, 12 were in "always" mode, which answered any message.
- Each server crash (full disk) put "The engine was restarted in the middle of this work" once per agent in each conversation, also in background jobs and follow-ups.

## Decision

- **`mover_tarefa`** (tasks set to write): changes state, owner and priority, or archives (nothing is deleted), always with a reason, which becomes a comment on the task. It follows the board's who-sees-what rule and does not start anyone's work. The prompt says to use it instead of asking a person.
- **A disconnected account or expired login waits**: the run goes back to the queue and checks every 2 minutes, for up to half an hour, and resumes from where it stopped. Whoever asked reads the notice once; follow-ups and colleagues wait quietly. After half an hour with no account, it fails as before.
- **A call beats "always"**: with someone called in the message (@Name or by name), only those called answer. "Always" applies to the message that calls no one. "Never" still always applies.
- **Engine crash without noise**: the return stays in the run's steps. In the conversation, the line appears only when a person asked for the work (not a follow-up, not background, not a colleague) and only on the first crash of that run.

## Consequences

- Whoever put an agent on "always" so it would hear everything no longer sees it answer when the message calls another. For it to take part, it needs to be called too.
- A truly disconnected account holds the work for up to half an hour before failing; the notice to the owner still goes out once.
- The PM now moves the board alone: archiving a task by mistake is undone from the UI, and the reason stays in the comment.
