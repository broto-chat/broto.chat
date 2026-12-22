# 0078. Agent polls

- Status: accepted
- Date: 2026-12-15
- Related: 0064 (options card)

## Context

In a channel, an agent that needs the group's decision (the meeting date, which proposal to follow)
asks in text, and the answers scatter across the conversation. Nobody counts the votes, and the
agent does not know when to stop waiting. The options card (0064) is a single person's choice: the
first one to tap decides.

## Decision

1. **New tool `abrir_enquete({ pergunta, opcoes, multipla, horas })`:**
   - 2 to 8 options, no repeats, one poll per reply;
   - default deadline of 24 h, at most 7 days;
   - only in a conversation with people: in a routine, the tool tells the agent to just do the work;
   - the poll goes in the agent's reply as the `enquete` part, with the votes inside.
2. **Who votes:** each participant in the conversation, through `POST /mensagens/:id/voto` with the
   list of chosen options.
   - Voting again replaces the vote, and an empty list removes it.
   - Without `multipla`, only one option counts.
   - Someone who is not a participant gets 403, and a closed poll gets 409.
3. **It closes when everyone has voted or at the deadline.** The server checks deadlines every
   minute and at startup. On closing, the poll is closed for everyone, and the result (votes per
   option and who voted) goes to the agent as an inbox message, only once (`enquete:<id>`). This way
   it continues the work with the group's decision.
4. **On screen:**
   - each option comes with a bar sized by its votes, the count and, on mouse hover, who voted for
     it;
   - the option the person picked is highlighted;
   - the footer shows how many votes there are and when it closes;
   - once closed, the poll highlights the winning option.

## Consequences

- The votes live in the message itself: whoever sees the conversation sees who voted for what.
  There is no secret ballot.
- People who join the conversation after the poll is open also vote, and "everyone voted" counts
  whoever is in the conversation at the time of each vote.
