# 0064. Options card at the end of the reply

- Status: accepted
- Date: 2026-12-14
- Related: the `perguntar` tool (a question in the middle of the work, which waits for the answer)

## Context

Agents often end a reply with a text menu ("I can do it two ways:
1. … 2. … which do you prefer?"). The person then writes "the 2nd", or a sentence that repeats the
option. The `perguntar` tool already shows buttons, but it stops the work and waits, and the answer
stays in the request, outside the conversation. That suits a decision in the middle of the work,
not an offer at the end of a reply.

## Decision

1. **New tool `oferecer_escolhas`** (`pergunta` and 2 to 6 options):
   - it does not wait: it puts an `escolhas` part in the agent's reply, and the agent ends with a
     short line, without repeating the options;
   - it is once per reply, and the options are short and do not repeat;
   - the description says when to use it and tells the agent to use `perguntar` for a decision in
     the middle of the work.
2. **One tap answers:** `POST /api/w/:ws/mensagens/:id/escolha` with the option number.
   - The choice is stored on the card: who chose, which option and when.
   - It then becomes a message from the person, through the same route as someone typing. The
     permissions are the same (talk to the agent, write in the channel), and the agent receives it
     like any message.
   - The message text quotes the question and carries the option (`> pergunta` and the option). The
     agent reads the question in its own history, even without seeing the card. In a channel, the
     message calls the agent with @.
   - If the message fails to send, the card opens again.
3. **Only once:** a second answer gets a 409. In a channel, whoever answers first decides, and the
   card shows everyone what was chosen and by whom.
4. **On screen:**
   - the options are numbered, and keys 1 to 6 choose;
   - once answered, the card marks the chosen option, fades the others and says who answered and
     when.

## Consequences

- An agent that ignores the tool keeps writing the list as text. Nothing prevents it.
- The choice starts a run the way a typed message would.
- There is no "other answer" on the card: for that, the person writes in the usual field.
