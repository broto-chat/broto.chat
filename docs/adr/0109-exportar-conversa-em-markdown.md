# 0109. Export the conversation as Markdown

- Status: accepted
- Date: 2026-12-15
- Related: 0068 (attachments), 0078 (polls)

## Context

What gets decided in a conversation with agents (a review, a plan, the discussion of a bug) often
needs to go somewhere else: a PR description, a document, an email. Today that means copying message
by message.

## Decision

1. **A download button** at the top of the conversation and of the thread. It produces a `.md` named
   after the conversation.
2. **The format:** title, the workspace and the export time in the workspace's timezone; each message
   with author, date and time, the text, and whatever came with it in a quote (attachment with size,
   delivery, brain page, memory, error, change, options with the chosen one, poll with the votes).
   Work steps and cards are left out. The conversation carries only the top level, with how many
   replies each thread has; a thread is downloaded from the thread itself.
3. **Whoever sees it, downloads it.** The route follows the same visibility as the conversation,
   goes up to 10 thousand messages, is not cached and goes into the workspace history.

## Consequences

- The text goes out as it was written: a secret someone pasted into a message goes out too, as it
  would when copying.
