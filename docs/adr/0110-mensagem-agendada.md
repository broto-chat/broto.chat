# 0110. Scheduled message

- Status: accepted
- Date: 2026-12-15
- Related: 0049 (quick chat), 0068 (attachments)

## Context

Much of what a person wants to tell the team has a right time: the request for when the AI account
comes back from its limit, the task for Monday morning, the reminder to the channel before the
meeting. Without scheduling, they need to be at the computer at that time, or create a routine for
something that happens only once.

## Decision

1. **Send later** in the message field (conversation and thread): a clock next to Send opens the
   preset times (in 1 hour, tomorrow at 9:00, Monday at 9:00) and a day and time of choice. Between
   1 minute and 1 year ahead; up to 100 pending per person; text only, no attachment.
2. **At the time, it goes out as the person.** The route's send became `enviaMensagem`, used by the
   route and by the scheduled-message clock: the same permission checks (channel, talking to the
   agent), the same mentions and the same waking of whoever answers, with the person and role read
   from the database at that moment, not the ones from when they scheduled.
3. **Only once.** The scheduled message changes state before sending, in a conditional swap: with
   two servers, only one sends. If it cannot (the person left the workspace, lost the permission, the
   channel was archived), it is left as failed, with the reason, and the conversation shows that in
   place of the scheduled message.
4. **Only for whoever wrote it.** The list, cancel and realtime notices are for that person only.

## Consequences

- The clock checks every 20 s: the message goes out up to 20 s after the time.
- The text stays stored in the database until it goes out, like a draft on the server.
