# 0033. Memory with local similarity search

- Status: proposed
- Date: 2026-12-11

## Context

`buscar_memoria` counted words in common. Someone asking "what drink does she prefer?" would not find
"likes coffee". Vector search solves it, but nothing may leave the machine (local first) and a
local-only agent never talks to the cloud (ADR 0028).

## Decision

- Embeddings only through Ollama (`POST /api/embed`), at the `OLLAMA_URL` the engine already uses. Model in
  `MEMORIA_EMBEDDING_MODELO` (default `nomic-embed-text`). Off by default
  (`MEMORIA_EMBEDDINGS=ligado` turns it on).
- Vectors only in process memory, per agent, with id and text hash. No new table. After a
  restart, they are recomputed on the first search. At most 500 memories (the most recent) per search.
- Any failure (Ollama down, model missing, timeout) returns the earlier word search, with no error.
- A local-only agent, or one with an Ollama provider, only vectorizes if the address is on this machine or on a
  private network. No call to a cloud provider.

## Consequences

- Cost: one local call per new or changed memory and one per search.
- Persisting the vectors (table) is left as a next step, with the database owner.

## Note: hybrid search

The text index (SQLite FTS5, no new dependency) always answers. With vectors on, the two lists are merged by rank (reciprocal rank fusion, k = 60), and what appears in both moves up. A failure in the vectors, when saving, deleting or searching, does not take down the text search.
