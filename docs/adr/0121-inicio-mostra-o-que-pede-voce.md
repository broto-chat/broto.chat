# 0121. Home shows what needs you before the work in progress

Date: 16/12/2026 · Status: accepted

## Context

On the first real use, with the whole team working, Home had 20 lines of "working now" (running executions, background jobs and notices of finished processes) before the list of what is waiting for the person. The agents' questions were there, but below the fold, and seemed not to show up. Also, an agent that asked the same thing again left two identical questions waiting.

## Decision

- "Working now" shows 3 jobs, the running ones first, and a "N more working, M queued" that opens the rest.
- In the inbox, an agent that asks again in the same conversation (and thread) replaces the previous question that has not been answered yet: only the newest one waits.

## Consequences

- What needs the person fits on the first screen even with the whole team working.
- The old question stays in the conversation, with the options, for whoever wants to answer there.
