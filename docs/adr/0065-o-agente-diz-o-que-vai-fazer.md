# 0065. The agent says in one line what it will do, before a long job

- Status: accepted
- Date: 2026-12-14
- Related: 0064 (options card)

## Context

Between a request that takes a minute or two (a search, a browser page, a few files) and the
reply, the conversation only shows "Thinking" and the step name. That is the app saying the agent
is working, not the agent saying what it will do. The person does not know whether it understood
the request until the reply arrives.

## Decision

1. **New tool `avisar_agora({ texto })`.** It posts right away, in the conversation (and thread)
   that the run serves, a line from the agent saying what it will do. The description forbids
   results, deadlines, questions and requests for a key, because the result goes in the reply. It
   also says not to use it for quick things.
2. **What the person reads (`linhaDeAgora`):**
   - a single line, up to 200 characters;
   - no `@`, so it does not wake anyone;
   - a line that looks like a key, password or token is refused whole, not masked.
3. **One per run.** The second call returns "carry on with the work" and posts nothing.
4. **Only when someone is waiting:** the run must have a conversation and a person behind it. In a
   routine and in a request from another agent, the tool does not post and tells the agent to just
   do the work.
5. The line is an ordinary agent message, tied to the run. It does not call other agents and stays
   in the history.

## Consequences

- An agent that does not use the tool stays silent until the reply, as before.
- A conversation with a lot of long work gets one extra line per request.
