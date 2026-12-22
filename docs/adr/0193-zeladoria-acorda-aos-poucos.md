# 0193. Housekeeping wakes stalled tasks gradually

Date: 12/18/2026 · Status: accepted (follows ADRs 0169 and 0188)

## Context

Housekeeping sends a note to the owner of each stalled task (ADR 0169). In one pass, it found 11 stalled tasks and woke all 11 in the same second. Each note opens a whole run, with system, tools and the task diary. Five finished and added up to 1.25 million input tokens, almost everything the team spent that day. The other six failed: the burst exhausted the account limit, and they were counted as nudged anyway.

## Decision

- In one pass, housekeeping nudges at most 2 stalled tasks (`CUTUCADAS_POR_VOLTA`) and at most one per agent.
- The others keep the finding open and enter the next pass, 30 minutes later.
- Questions to people, copies and space stay as they were.

## Consequences

- A pile of stalled tasks becomes a few runs per hour, not a burst that exhausts the account limit and makes the nudges themselves fail.
- With many stalled tasks, the last one may wait a few hours for the note. For a task stalled for more than 6 hours, this changes nothing for the user.
