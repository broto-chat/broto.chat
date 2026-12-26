# 0239. Tool names and tool group ids in English, with the old names still accepted

- Status: accepted
- Date: 2026-12-25
- Related: 0203 (English stored values with dual input), 0237 (access levels and stored JSON values in English)

## Context

The names of the tools an agent calls (`mover_tarefa`, `buscar_na_conversa`, `navegador_abrir`, `voltar_quando`) and the ids of the tool groups (`arquivos`, `tarefas`, `zeladoria`) are still Portuguese. They are not only code. The model sees them in its tool list and in what it wrote before, the Claude Code bridge and the person's MCP connector list them, approvals and effects store them, an agent stores its approved list and its access by group, autonomy rules point at them, and old team packs, subagent packages and memories name them.

## Decision

1. **One map.** `RENAMED_TOOLS` and `RENAMED_GROUPS` (`packages/types/src/renamedTools.ts`) go from the old name to the new one. The new name is `snake_case` English, the group id is one English word. Names that are already English stay out. The map is the only place that knows both spellings.
2. **One normalizer, applied where a name comes in.** `englishTool`, `englishGroup`, `englishToolList`, `englishRuleTarget`, `englishRules` and `englishGroupKeys` accept both spellings and answer the new one. They are applied to: the call a model makes and the one the bridge receives (`find` of the run, `tool`, `askPerson`), the MCP `tools/call`, the approved list and the autonomy rules (`validAlways`, `policyOf`, `workspacePolicyOf`), the access object (`englishAccesses`), request bodies (the agent, policies, conversation scope), team packs and Claude Code subagent packages, management items, the rows of approvals, effects, agents, policies and scopes, and the history of a run (`englishTurns`). The server, the lists it exposes and the catalogs name only the new ones.
3. **Data migration.** Each tool group has its migration, generated from the map (`english-values.json`, sections `toolNames` and `groupIds` of a group, `valueMigration`) with an inverse for the round trip test: `approvals.tool`, `effects.tool`, the elements of `agents.always_approved`, the `ferramenta:` targets of the rules in `agents.autonomy`, `departments.autonomy` and `workspaces.settings`, `conversation_scope.group_name` and the keys of `agents.access`. What is not the expected JSON is left alone. `RENAMED_TOOLS` and `RENAMED_GROUPS` must equal the migrated groups (a test checks it).
4. **What stays as it was.** Rows that are history are read through the normalizer and not rewritten: the steps of a message and of a run, the history of a run, the data of events and changes. The names of app tools (`slug__tool`) and the ids `app:<id>` are not ours. The action category ids (`arquivos`, `tarefas` in `cat:`), the management item types (`criar_agente`) and the machine protocol are other vocabularies and are not touched here.
5. **Groups, one PR each.** The first PR adds the map, the normalizer and the migration generator with nothing renamed. Then files, commands, web and wiki, tasks, conversations, memory, computer, vault, management and the rest. A PR edits the map, the group in the migration map, the code and the texts that name the tools.
6. **Removal.** The old names are read for two versions after the one that ships each group, like the other groups.

## Consequences

- A model that learned an old name from a memory or an old message still gets its call done.
- An old client that checks a tool name in an approval (`perguntar`) sees the new one, so clients and servers are updated together, as with the values.
- The list of tools in the context of the model changes, so the pinned context is measured again.
