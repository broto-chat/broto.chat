# 0213. A judge before an agent's message wakes a colleague

Date: 2026-12-23 · Status: accepted (uses ADR 0211)

## Context

An agent's message in a channel wakes every colleague it names. Agents name each other all the time without asking anything: "Comecei a #706. Quando o PR abrir, chamo o @Quirino", "Combinado, @Paula", a status line. Each named colleague then ran a whole turn, read the conversation and answered only `SILENCIO`. On the team's own server, 31 of 144 finished runs in two days ended like that, about 25K tokens each.

A rule on words would miss most of them and stop real requests. We tried a judge on 60 real agent-to-agent wakes from the same server: 30 that ended in silence and 30 where the colleague wrote more than 300 tokens. With the prompt below, Haiku still woke 10 of the 30 silent ones and skipped 6 with work; Sonnet woke 3 of the 30 silent ones, and each of the 4 it skipped was read by hand as a message that said the author would call the colleague later.

## Decision

- Before a message from an agent wakes a named colleague, a light request (ADR 0211) to the colleague's provider asks whether the message has something for them now: a question, a request, work ready for them to look at again, a failure or a disagreement they must answer. A promise to call them later, an acknowledgement, a status or a result meant for someone else is not.
- Only an explicit "no" leaves the colleague asleep, with an `agente.nao_acordou` event in the history. Any other answer, an error or no account wakes them as before.
- The judge's tokens count on the run of the agent that wrote the message.
- People's messages, the chain limit and the per-pair limit are unchanged. Codex agents are woken without the judge, since Codex has no light request yet.

## Consequences

- A wake that would end in silence costs about 1.7K tokens on Sonnet instead of a full run.
- A wake waits for the judge first, a few seconds.
- A colleague the judge wrongly skips is the risk. The judge leans to waking, and the skip is in the history, where a person can see who was not called.
