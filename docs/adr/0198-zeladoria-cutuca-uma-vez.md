# 0198. Housekeeping nudges once and then asks

Date: 2026-12-21 · Status: accepted (follows ADRs 0169 and 0193)

## Context

Housekeeping sends a note to the owner of a stalled task and, if nothing changes in a day, takes the question to a person (ADR 0169). In the local database, the same tasks were nudged 14 times in three and a half days, once every six hours, and the question never reached anyone. That was 20 to 30 nudges per day, half failing, and each one that finished cost close to 480 thousand input tokens.

The cause: the run opened by the note itself makes the task look alive. With no problem in sight, the finding was resolved; six hours later the task looked stalled again, a new finding was born and the note went out again. The one day deadline was never reached.

## Decision

- A stalled task finding that was already nudged is not resolved just because the task moved again. It keeps waiting while the task is in progress and not archived.
- It is resolved when the task leaves "doing" (done, review, to do) or is archived.
- Once the deadline passes, if the task is stalled again, the question goes to the person, as ADR 0169 already foresaw.

## Consequences

- Each stalled task gets one note at a time and, if it does not move, becomes a question to a person, instead of a note every six hours.
- An agent that resumes the task and works on it for more than a day without closing gets the question anyway. That is what we want: after a note, a person decides.
