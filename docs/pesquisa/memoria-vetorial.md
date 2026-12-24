# Memory by vector search (sqlite-vec): research for issue #15

Date: 2026-12-10. Author: Bruno (backend). Starting principle: **local first**, no memory leaving the machine unless the person chooses.

## Today
- Each agent has rows in `memorias` (short text, state `ativa`). The engine injects **all the active ones** into the prompt (`motor.ts`, `this.db.memorias(agente.id, 'ativa')`) and there is a curation that merges and removes repeats.
- The search that already exists is by text: FTS5 with `bm25` on the brain notes (`buscaCerebro`) and `buscaNaConversa`.
- It works well with dozens of memories. The cost grows with their number (tokens per run) and curation only postpones the problem.

## What I tested (Mac arm64, Bun 1.4.5)
1. `sqlite-vec@0.1.9` (npm; the native Mac binary weighs ~168 KB) loads in `bun:sqlite`, creates `vec0` and answers KNN (`where emb match ? and k = 1`). It worked.
2. **It only works if Bun uses a SQLite with extensions**: in the macOS system SQLite `load` fails with "This build of sqlite3 does not support dynamic extension loading". It took `Database.setCustomSQLite('/opt/homebrew/opt/sqlite/lib/libsqlite3.dylib')`, that is, it depends on Homebrew on the person's machine. On Linux it works directly; on Windows I did not test.
3. Brute-force scan in JS (dot product on `Float32Array`): 10 thousand memories with 768 dimensions take ~10 ms and 31 MB. Memory per agent stays far below that.

## Where the vectors come from (the most important point)
| Source | Local? | Note |
|---|---|---|
| Ollama (`nomic-embed-text` etc.) | yes | not installed by default; detect `localhost:11434` |
| OpenAI API (`text-embedding-3-small`) | no | the memory text leaves the machine; only if the person turns it on |
| In-process model (transformers.js) | yes | hundreds of MB and CPU; heavy for the app |

Secrets never go through the model: memories that look like secrets (key, password) must not be embedded or sent to any API.

## Recommendation
1. **Do not adopt sqlite-vec now.** The native dependency breaks on default macOS and complicates packaging (the server is a `bun build` with the extension outside the bundle). For the real memory size per agent, brute-force scan is enough.
2. **`Indice` interface in the engine** (`indexa(memoriaId, texto)`, `busca(agenteId, consulta, k)`), with two implementations: the brute one (vectors as `float32` BLOB in a `memorias_vetor` table, cosine in JS) and, if it ever passes ~50 thousand vectors, sqlite-vec behind the same interface with a fallback to the brute one when the extension does not load.
3. **Hybrid search**: FTS5 (bm25) + vector, fused by RRF. FTS remains the only path when there is no embeddings provider (demo, no Ollama, no key), so nothing gets worse.
4. **Opt-in embeddings provider**, in the config: default off; detected Ollama stays as a suggestion; external API only by explicit choice, with a notice of what leaves the machine.
5. **Use in the prompt**: below ~30 active memories it keeps injecting everything; above that it injects the top-k most relevant to the request + the ones marked as pinned, and exposes the `lembrar_buscar` tool for the agent to search for more.
6. A new memory enters the index in the background (off the response path, like the conversation summary); switching the embedding model reindexes everything (store `modelo` and `dims` per vector).

## Proposed steps (separate issues, after Paula accepts)
1. `memorias_vetor` table + migration (`@dev1`) and the `Indice` interface with brute search + tests (`@dev4`).
2. Embeddings provider (Ollama/OpenAI-compatible) in `packages/engine/provedores` and an option in `packages/config` (`@dev4`).
3. Hybrid search + relevance cutoff in the prompt + search tool (`@dev4`).
4. Adjustment to the memory screen to show "indexed / no index" (`@dev2`, after the design).
5. ADR 0026 with the decision (needs Enrick's approval: cost/direction, because it changes where the memory text goes).

## Sources
- sqlite-vec documentation for Bun (alexgarcia.xyz/sqlite-vec/js.html): `Database.setCustomSQLite` on macOS.
- Local tests described above.
