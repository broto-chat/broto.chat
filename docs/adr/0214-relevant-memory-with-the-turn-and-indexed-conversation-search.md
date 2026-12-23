# 0214. The older memories that match a request come with the turn, and the conversation search uses the index

Date: 2026-12-23 · Status: accepted (keeps ADR 0210's stable system text)

## Context

The agent's system text holds its newest memories up to 2,400 characters and points at `buscar_memoria` for the rest. A rule saved months ago, on exactly the subject of the request, stayed out unless the agent thought of searching, and choosing memories by the request inside the system text would change it on every run and undo the cache of ADR 0210.

`buscar_na_conversa` read the messages with `LIKE` on every word, newest first: accents had to match, a partial match found nothing, and the most relevant message came last. The messages already have a full-text index (`messages_search`), used by the app's own search.

## Decision

- The turn's request is followed by up to 4 of the agent's older memories (those left out of the system text) that share at least two words of four or more letters with it, best match first, each cut at 300 characters. With none, nothing is added. The system text does not change.
- `buscar_memoria` without similarity search uses the same matching.
- `buscar_na_conversa` searches `messages_search`: accents ignored, words matched by their start, ranked by relevance, then by date. When no message has every word, the messages with some of them come back, best first.

## Consequences

- The memory that matters arrives without a tool call, and costs only its own lines.
- The system text, and so the cache, stays the same from one request to the next.
- A search in a conversation finds what was said with other accents or word endings, in fewer tries.
