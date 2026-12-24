# 0215. Claude Code sessions are not resumed between runs

Date: 2026-12-23 · Status: accepted

## Context

Resuming the agent's Claude Code session in each conversation, and sending only the new messages, looked like a way to stop sending the history again. We measured before building it, on the team's own server (runs since 14/12):

- 88% of the runs that follow another run of the same agent in the same conversation start less than an hour later, so the cache would usually be warm.
- A run starts at about 64K tokens (Claude Code's own prompt and the tools) plus 4K of history, and ends at a median of 80K (p90 110K): its tool calls and results add about 16K.
- A resumed session starts where the last one ended, and every call of the run reads the whole session again. After five runs, each call would read about 90K tokens more than a fresh run, about 9K weighted with the cache, over about five calls a run: some 45K more per run, to save about 5K of history written to the cache.

## Decision

- Each run stays a new `claude -p` with the agent's system text in the system prompt (ADR 0210), the summary and a bounded window of the conversation in the turn.
- Continuity between runs comes from the conversation summary, the window, the memory and the task journal, not from the previous run's tool results.

## Consequences

- The cost of a run does not grow with the age of the conversation.
- An agent does not see the raw tool results of its earlier runs; what it needs from them has to be in its messages, its memory or the task.
- Worth measuring again if runs become long conversations in one process, where the session would be alive anyway.
