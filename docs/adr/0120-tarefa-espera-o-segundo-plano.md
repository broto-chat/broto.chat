# 0120. The task waits for its own background work

Date: 2026-12-16 · Status: accepted (adjusts ADR 0084 and the task's turn loop)

## Context

On the first real use, 12 of the 14 tasks started went to review within half an hour, with no plan item done and no PR. The agent planned and handed the long work to the background, as the tool asks. Then three things happened:

- The task session ended, and the loop called the agent again ("Continue from where you left off").
- It answered that the work was running, and the loop called again. After 8 turns, the task went to review.
- The background work was born without a `tarefaId`. So it did not advance the task's plan, and its end did not return to the task.

## Decision

- Background work created in a task session carries its `tarefaId`.
  - It can check off the plan items.
  - When it finishes, the task follows the usual path: it continues, goes to evaluation or goes to review.
- At the end of a session, if the agent has background work for that task queued or running, the task stays in "doing" and waits. It spends no turn and does not call the agent.

## Consequences

- A task only goes to review when its work has finished, or when the turns truly run out.
- Whoever looks at the board sees "doing" while the background runs, not a review with nothing to review.
