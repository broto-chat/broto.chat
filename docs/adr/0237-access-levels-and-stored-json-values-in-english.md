# 0237. Access levels and the values inside stored JSON in English

- Status: accepted
- Date: 2026-12-25
- Related: 0203 (English stored values with dual input)

## Context

ADR 0203 moved the enumerated columns to English. What was left were the values that live inside
JSON columns or travel as the level of an action: the access level of a tool group (`ler`,
`escrever`, `nenhum`), the level of an action (`nivel`), the values and keys inside `changes` and
`events`, the key of a watcher target, and a few more. The model, the mobile app and old team packs
still send the old words.

## Decision

1. **Access levels are `none`, `read` and `write`.** The type `Access`, the level of an action and of
   a tool definition, the `agents.access` JSON, `conversation_scope.access`/`previous` and
   `connection_uses.level` store and answer English only.
2. **JSON values get a migration too.** The map `packages/db/english-values.json` has a `json` section
   next to `columns`: `table.column` holding a JSON object whose string values are renamed with
   `json_each` and `json_group_object`, with an inverse for the round trip test. Rows that are not a
   JSON object of text values are left as they are.
3. **The old words are still read** where they can arrive: request bodies (`listAcceptingOld`), the
   arguments of management tools, team packs and Claude Code subagent packages, the stored JSON of
   `changes` and of proposal items, and the conversation scope rows.
4. **The machine protocol is not an access level.** `acao: 'ler' | 'escrever'` in the messages between
   the server and the machine program is a separate vocabulary and is not touched here.
5. **Catalog keys follow the values** (`chat.scope.level.read`).
6. **The data of events and changes.** The map has a `paths` section: for an event type prefix or a change
   target, the keys inside `events.data`, `changes.before_data` and `changes.after_data` that hold a mapped
   value (for example `metodo` and `onde` of the approval events, `de` and `para` of a scope reduction, `antes.acessos`
   of an agent change). Only the values are rewritten, never the keys, which are serialized properties that
   the audit filters and exports read. `events.where` maps the place a command ran (`maquina` to `machine`).
   The same table is read at the edge (`englishEventData`, `englishChangeData`) so rows written by an
   older server are shown in English.

## Consequences

- The agent tools keep their Portuguese names; only the level they declare changed.
- The old words are read for two versions after the one that ships this, like the other groups.

## Watchers

The target of a watcher keeps its keys but the `repetir` key of a callback link becomes `repeat`, and the
page condition (`aparecer`, `sumir`, `mudar`) is rewritten to `appear`, `disappear`, `change`. A `paths`
entry with `renameTo` renames a key and moves its value as it is (a JSON `true` stays `true`). The tool
parameter `repetir` of `voltar_quando` is `repeat`; the old name is still read.
