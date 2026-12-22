# 0015. Requests between agents with a lifecycle, resilience and conversation memory

- Status: accepted
- Date: 2026-12-10

## Context

`chamar_agente` created a run for the other agent and forgot about it. Whoever asked did not
receive the answer and did not know whether the other had failed. Nothing stopped an agent from
asking someone who was already waiting for it. A network drop or a usage limit brought the work
down at once. After restarting the server, the tool that was in the middle appeared as "declined
by the person". A conversation's memory was the last 15 messages, cut off.

We looked at the A2A protocol (a task with states: submitted, working, input required, completed,
failed, canceled) and LangGraph's durable execution (pause and resume from the same point). We
also looked at the multi-agent system failures cataloged in MAST: information one agent does not
pass to the other, a conversation that restarts, nobody stops waiting.

## Decision

**A delegation is its own record**, with who asked, who serves, the call waiting for the answer,
the request, the context, the deadline, the depth and the chain of who is already waiting. The
states are sent, working, needs_info (the other is waiting for an approval), completed, failed,
expired and canceled.

**Whoever asks waits and continues.** By default the asker's run waits and goes back to the queue
when all answers arrive. The answer enters as the tool result: the other's full text, or the
reason for the failure and what to do about it. "esperar=false" is for notices.

**Mandatory context in the request.** The tool asks for what the other needs to know, and the
request says that someone is waiting for the complete answer.

**Locks.**
- Cycle: you cannot ask someone who is already waiting for you.
- Maximum depth of 4.
- At most 6 open requests per run.
- An identical request to the same agent is reused.
- Deadline of 30 minutes by default, up to 24 h. On expiry, the other stops and the asker goes on
  knowing.
- Stopping the asker cancels, in cascade, whoever was working for it.

**Run resilience.**
- Temporary errors (429, 5xx, timeout, network) wait and retry, up to 3 times, with growing
  waits. The person sees no error.
- After a restart, the call that was in the middle returns as "interrupted: check whether it
  already took effect before repeating", and not as a decline.
- The backup brain (previous ADR) still applies.

**Conversation memory.**
- The agent's turn carries a summary of what came before and the recent messages up to a budget
  (about 3,000 tokens, at least 6 messages).
- When the conversation goes beyond 40 messages outside the summary, the oldest are folded into it
  after the reply, out of the way. The summary keeps decisions, open requests, deadlines and
  amounts.
- Without AI (demo) or if the model fails, the summary is made without a model, favoring lines
  with a decision, deadline or amount.
- The `buscar_na_conversa` tool finds what was said before, without loading the whole history.

**Visible.** The request shows up as a live card in the conversation, with state, deadline and a
cancel button. Team gains the Requests view, with the requests in progress, the response rate, the
average time, the ones that failed or expired and who receives the most requests.

## Consequences

- An agent coordinates others and delivers a single result, without depending on the person to
  join the parts.
- The cost of a long conversation stays stable; the summary spends a cheap call now and then.
- The engine still runs in a single process. A durable queue between machines is left for when
  there is more than one server.
