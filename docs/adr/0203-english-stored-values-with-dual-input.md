# 0203. Stored values and field values in English, with the old ones still accepted on input

- Status: accepted
- Date: 2026-12-22
- Related: 0199 (English as the project language), 0202 (English route paths with legacy aliases)

## Context

ADR 0199 moves the whole project to English. Tables, columns and paths are done. What remained were
the enumerated values that live in the database and travel in the API (`'a_fazer'`, `'agenda'`,
`'uma vez'`, ...), the keys and values inside stored JSON, and the field names of request and
response bodies. Old mobile builds, installed machines, `broto` CLIs, team packs and the models
themselves know the old values, so the change cannot reject them overnight.

## Decision

1. **English is the only canonical value.** `@broto/tipos` types and zod schemas name only the English
   value. Everything the server writes, stores and answers is English.
2. **One map.** `packages/db/valores-em-ingles.json` lists every `table.column` with its old to new
   values, grouped by theme, with a `status` (`migrated` or `planned`). It is the versioned inventory
   for the next layers.
3. **One migration per group**, generated from the map (`migracaoDeValores`), with an inverse used only
   by the round trip test. A column with a default is rebuilt, because SQLite cannot change a default
   in place.
4. **Dual reading on input.** `valorEmIngles` (`packages/tipos/src/valoresRenomeados.ts`) turns an old
   value into the new one. It is applied where old values can still arrive: request bodies (the zod
   helper `enumeraAceitandoAntigo`), team packs, and the arguments of agent tools, whose models may have
   learned or stored the old words. A test keeps the runtime table equal to the migrated groups of the
   map.
5. **Groups, one PR each.** First `tasks` and `routines`. Next: agents, conversations and authors,
   roles, approvals, runs, events, connections, knowledge, meetings, housekeeping; then the JSON inside
   messages (`parts`), then the field names of bodies and responses.
6. **Removal.** The old values are read for two versions after the one that ships each group, like the
   route aliases of ADR 0202.

## Consequences

- A new client talking to an older server sends English values the old server rejects, so clients and
  servers should be updated together, as with the paths.
- Old clients receive English values they do not know. They were already told to update by ADR 0202.
- Agent prompts and tool descriptions name the English values; the old words are still understood.
