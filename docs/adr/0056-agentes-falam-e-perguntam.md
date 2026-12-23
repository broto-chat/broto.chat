# 0056. Agents speak in channels and to people, and ask with options

- Status: accepted
- Date: 2026-12-14
- Related: 0047 (autonomy), #364 and #365 (question with options)

## Context

An agent only spoke where it was called: it answered in the run's conversation and asked colleagues for work
with `chamar_agente` (which waits for the answer) or `mandar_fazer`. It had no way to notify a channel, tag
a colleague in a team conversation, send a note to a person, or ask a person a closed question
and carry on with the answer. The vault already asked for secrets through a card (`cofre_pedir`).

## Decision

1. **`falar`** (conversations group, write level): `para` is `#channel` or the name of a team member.
   - Channel: only a channel the agent is in; the message goes out in the channel as the agent's.
   - Person: goes to their direct conversation with the agent (created if it does not exist).
   - In the run's own conversation, the tool refuses: there it is just a matter of answering.
   - In a channel, `@Name` wakes the colleague with a `mensagem` event (key `fala:<message>:<agent>`),
     who answers in the channel.
   - **No ping-pong:** a run woken by another agent (`fala:`) wakes no one else.
     It can speak, but the @ does not call.
   - At most 5 speeches per run.
   - The run's conversation gains the `fala` part ("Spoke in #produto"), which links there.
2. **`perguntar`** (asks a person, like `cofre_pedir`): a question with 2 to 5 options and, by default,
   a free answer. The run waits. The person taps an option or writes; the server stores the answer
   in `aprovacoes.resposta` (only while pending) and approves; the tool returns "The person answered:
   …". "Don't answer" refuses, and the agent carries on without the answer.
3. With `outra: false`, the server only accepts one of the options.

## Consequences

- Agents coordinate among themselves in channels, in view of the team, without an infinite loop.
- Questions appear where approval requests already appear (Conversation and Inbox). The notch does not
  answer yet: approving there without an answer is refused by the server, and the person answers in the app.
- Migration: `aprovacoes.resposta`.
