# 0096. Vault on screen and a bridge that waits for the person

- Status: accepted
- Date: 2026-12-15
- Related: 0059 (help on screen), 0085 (commands through broto), 0095 (flows between people and agents)

## Context

The team's QA needed to log in to the staging site. The person put the login in the vault and released
the item to her. Even so, the agent could not type the password:

- `cofre_digitar` was a vault write tool, and the default vault access is read. She saw the item and
  could ask for a login, but had no way to use it.
- She asked for help on screen. The request "expired after 5 minutes", but the person approved right
  after, and the approval was lost: nobody woke the agent.

The 5 minutes do not come from broto, which waits up to 30. They come from Claude Code's HTTP client:
a response with no header for 5 minutes is cut off, and proxies tend to cut earlier.

## Decision

1. **Typing what it received is a read.** `cofre_digitar` moves to the vault's read level. The item is
   already released agent by agent and the value never reaches the model; write access stays for using
   keys in commands. The action stays medium risk, so the autonomy policy decides whether to ask for
   the OK.
2. **Straight into the field.** `cofre_digitar` accepts `campo_da_pagina` (label, placeholder or
   selector) and `enviar`: it fills in the browser without depending on the cursor. The page text that
   goes back to the agent swaps the value for `••••`, and the label of a password field never uses its
   value.
3. **The bridge answers as a stream.** A tool call through the MCP bridge, when the client accepts
   `text/event-stream`, gets the header right away and a ping comment every 20 s until the response,
   which comes out as one message of the stream. The wait of up to 30 minutes for a person no longer
   drops at 5.
4. **A late decision wakes the agent.** If the person approves or refuses after the job already
   finished, the agent is woken in the same conversation with what they decided and the note, to
   resume where it stopped. It counts as a person's request: it does not stay silent.

## Consequences

- An agent with the vault on read and the item released logs in to staging sites by itself, with the
  person's OK when the policy asks.
- No person's decision is lost: either the call is still waiting, or the agent wakes up.
- Clients that do not accept a stream keep receiving JSON, as before.
