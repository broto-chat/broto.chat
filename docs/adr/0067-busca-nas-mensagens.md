# 0067. Search in workspace messages, in ⌘K

- Status: accepted
- Date: 2026-12-15
- Related: link to a message (#524)

## Context

⌘K led to agents, channels, pages and brain notes, but did not find what was said. To find "that
message about billing", you had to remember the conversation, open it and use the search inside it.

## Decision

1. **A text index in SQLite (FTS5) that follows the `mensagens` table:**
   - it is an external-content table, with no copy of the text;
   - insert, delete and update triggers keep it up to date;
   - the migration rebuilds the index for the messages that already exist;
   - the tokenizer is the same as the brain's (`unicode61`, accent-insensitive).
2. **Only what the person sees:** messages from conversations they take part in. System messages
   are left out. The filter is in the query, not on screen.
3. **How it searches:** all the words, by word prefix, accent-insensitive, newest first, up to 30.
   The snippet comes back with the hits highlighted.
4. **Filters in the field itself:**
   - `de:nome` filters by agent or person;
   - `em:canal` filters by channel, with or without #, or by the direct conversation with an agent;
   - names match by prefix, accent-insensitive;
   - with a filter, ⌘K shows only messages and does not offer "Ask…".
5. **Picking a hit** opens the conversation at the message (`?m=`, from #524). In a thread, it
   opens at the message that started the thread.

## Consequences

- The migration reads all messages once. On a large database, the first startup after the update
  takes a bit longer.
- The index takes more disk space, proportional to the message text.
- Searching for a fragment in the middle of a word ("ramento") does not find it. A word prefix
  does.
