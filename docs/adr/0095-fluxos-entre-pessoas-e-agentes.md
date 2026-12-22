# 0095. Flows between people and agents: who wakes up, how far the chain goes, and work does not stop

- Status: accepted
- Date: 2026-12-15
- Related: 0017 (agent inbox), 0056 (agents talk and ask), 0084 (background)

## Context

In a real team (PM, three devs and QA, with #tarefas, #pr-review and #pr-producao), the conversation
stalled all the time:

- Lia approved the PR and wrote "@Rui, you can do the merge"; Rui never found out. The person had to
  send "@Rui" again, and this happened several times in one day.
- The person wrote "I already put the account in the vault" in the channel, and nobody answered until
  they sent "@Lia" in a second message.
- Max sent 7 nearly identical statuses in 2 minutes ("Task #1 is still stuck..."), one for each event
  that woke it.
- "I'll look again in two hours", "I'll continue when the checks finish": the agent said it and the
  work stopped there.
- The work Seiva handed to Max happened in the direct conversation, far from the agreed channel.
- Seiva asked for 7 OKs in a row for a single setup; Lia, 3 for a test.
- An empty reply became a blank bubble.

The causes: only the `falar` tool to another channel woke whoever was tagged; the final reply woke
nobody. Whoever was woken by another agent could not wake anyone else, which killed the PM, dev and QA
chain. In the channel, only an @ called someone. Outside a routine, the agent had no way to stay quiet.

## Decision

1. **An agent's reply in a channel wakes whoever it calls**: @Name, or the name at the start
   ("Rui, ...") or followed by a comma or colon. Whoever asked for the work by delegation is not woken
   again, because the reply already goes back to them.
2. **The chain has a step limit, not a one-step limit**: up to 6 agents in a row without a person in
   between (the depth goes in the event key), and at most 8 calls between the same two agents in 30
   minutes. Past that, broto logs it and the chain stops there. It applies to the reply and to `falar`.
3. **A person's message in a channel without @**:
   - the name at the start or followed by a comma calls the channel's agent;
   - without a name, whoever is in the conversation answers: the last agent in the thread; or the last
     one that spoke in the channel in the last 3 hours; or, if the channel has only one agent, that
     one;
   - each agent's "never" mode still applies.
4. **Stay quiet when nothing changed**:
   - when whoever woke the agent was a colleague or the system (not a person or a delegation), the
     request says so and it can answer with the silence mark;
   - if it is about to repeat almost the same thing it said there less than 30 minutes ago, with
     nobody in between, broto does not post and logs `agente.calou`.
5. **A promise becomes a return**: if the reply promises to come back ("I'll look again in two
   hours", "I'll tell you when he answers", "I'll continue when they finish") and the work did not set
   a return, watch, routine, process or background job, broto sets a single return at the stated time
   (30 minutes by default), in the same conversation.
6. **`chamar_agente` with `onde`**: the requested work can happen in a channel ("#tarefas"), in view of
   the team, instead of in the requester's conversation.
7. **Approve the rest of this task**: on the OK card, next to "Always approve", it approves this
   request and the next ones of the same job that can be released and undone. Those already waiting go
   out together. Irreversible ones and a person's requests keep asking.
8. An empty reply with no attachment does not become a message.

## Consequences

- More agents wake up on their own: the per-agent job ceiling (brakes) and the chain limit hold back
  the excess.
- Mentioning someone mid-sentence ("Rui has not started yet") calls nobody; calling needs the name at
  the start, with a comma, or the @.
