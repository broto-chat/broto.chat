# 0102. Reactions on messages

- Status: accepted
- Date: 2026-12-15
- Related: 0064 (options card), 0078 (polls)

## Context

In a conversation with several agents, many of the replies are just "ok", "seen" or "thanks". Each
one becomes a bubble, wakes whoever is following and pushes what matters up. People also had no way
to say "seen" or "agreed" without writing a message.

## Decision

1. **Eight emojis, the same for everyone**: 👍 ❤️ 😂 🎉 👀 ✅ 🙏 🚀 (`EMOJIS_DE_REACAO`). A short list
   fits a one-tap palette and needs no picker.
2. **`reacoes` table**, one row per message, author (person or agent) and emoji. Reactions come
   along with the messages, in a single query, and each change goes out as `mensagem-alterada`.
3. **Person**: the react button in the message actions opens the palette; tapping an existing
   reaction adds or removes yours. Reacting requires being able to write in the conversation and is
   not allowed in an archived channel.
4. **Agent**: the `reagir` tool reacts to a person's last message (or to a given message). If the
   reaction is enough, the agent replies with just the silence marker and nothing is posted; the
   marker only silences when the agent actually reacted in this run, so a person is never left
   without an answer.

## Consequences

- Fewer confirmation bubbles in conversations with agents.
- A reaction wakes no agent: it is not a message.
