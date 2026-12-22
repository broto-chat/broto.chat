# 0041. On-demand connector tools

- Status: proposed
- Date: 2026-12-11
- Task: #547 (the Claude Code MCP bridge list is left for #551)

## Context

The engine sent the model every tool of the agent on every call. On today's main that is
52 native tools with about 23 thousand characters of definition. Each connected connector adds all of
its own, with no limit: a connector with 60 tools (a common size for a code app) doubles the list.

Measured in the test (`buscaFerramentas.test.ts`, same count as `tamanhoDaLista`: name, description and
schema), 52 native tools plus a fake connector of 60:

| | characters | tokens (3.5 chars/token) |
| --- | --- | --- |
| before (everything in the list) | 46,551 | ~13,300 |
| after (native + `buscar_ferramentas`) | 23,756 | ~6,800 |

A 49% drop with one connector; it grows with each extra connector, because the after stays flat at
~23.7 thousand. The search definition costs 465 characters.

Anthropic's official documentation on tool search
(platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool, read on 2026-12-11) says:

- five typical MCP servers reach ~55 thousand tokens of definition and search usually cuts more
  than 85%, loading 3 to 5 tools per request;
- tool selection gets worse above 30 to 50 tools;
- `defer_loading: true` takes the tool out of the context, but the definition still goes in the body of
  every request; at least one tool cannot be deferred;
- the `cache_control` breakpoint goes on the last tool of the list ("Tool use with prompt
  caching" page). Neither page says that a deferred tool with `cache_control` errors; since a deferred tool
  is outside the prefix, a cache breakpoint on it makes no sense, so ours goes on the last
  loaded one (not measured against the API);
- every tool cited in a `tool_reference` must be in the request's `tools` list. When a
  connector leaves between the search and the resume, the engine removes the orphan reference from the history (#563);
- the API's own BM25 search accepts a query of up to 500 characters; ours uses the same cap and
  counts at most 20 terms (#563);
- deferred tools stay outside the system prefix; when found, they enter as a `tool_reference` in the
  history, so the cached prefix does not change ("Tool use with prompt caching" page);
- you can use your own search: a `tool_result` with `tool_reference` blocks, and the API expands it.

Those Anthropic numbers are theirs; ours are the ones in the table.

## Decision

- **When:** only if the run's kit goes above `FERRAMENTAS_LIMITE` (packages/config, default 60;
  0 turns it off). Below that nothing changes.
- **What is deferred:** only connector tools (group `app:`). Native tools are always loaded.
- **A single search, ours:** native tool `buscar_ferramentas` with in-memory BM25 over name
  (weight 3), description and parameter names and descriptions, accent-insensitive, with a similar word
  counting half. No database and no network. Returns up to 5 (at most 20).
- **Anthropic:** sends all tools, the deferred ones with `defer_loading`, and the search answers with
  `tool_reference`. The cache breakpoint goes on the last loaded tool. We do not use the
  server search (`tool_search_tool_*`) because it returns `server_tool_use` and
  `tool_search_tool_result` blocks that must come back intact in the history, and our neutral history
  (`historico.ts`) does not store provider blocks. With our own search the history stays the same for
  all providers and the switch to the backup brain keeps working.
- **OpenAI, Ollama, demo:** the list carries the loaded tools plus those already found. The found ones come from the
  history itself (`referencias` in the search result), so they survive approval, resume
  and restart with no new state.
- **Access, risk and approval:** the search only looks at the run's kit, which already comes filtered by the agent's
  access (`ferramentasPara`: "none" does not enter; "read" only brings read ones). The found tool
  is the same one in the kit, with the same `nivel`, `risco`, category and passage through autonomy and the
  verifier. `buscar_ferramentas` is read, low risk, knowledge category.
- **What the search step stores (#648):** the query, cut at the same 500 character cap, and
  the name and app of each tool released. The description comes from the app's server and is never stored.
- **Claude Code (MCP bridge):** outside this decision; the bridge list stays whole, without the search (#551).

## Effect on the prompt cache

Measured in the engine test with the Anthropic provider: the tool list is identical, byte for byte,
on every turn of the run, before and after the search. The cached prefix (tools and
system) is not invalidated by discovery. A run that does not pass the limit sends the same list as
before, so its cache does not change.

On providers without native deferral, each search that releases a new tool changes the list once and
the prefix from that point on is rewritten. It is cheaper than sending the whole connector on
every turn, but not free. This was not measured against a real API (tests without network);
checking `cache_read_input_tokens` on a real account is the next step.

## Consequences

- Less fixed context and better tool choice with many connectors.
- The model needs one more turn to find a connector tool.
- A bad search can hide the right tool; native tools are never hidden.
- Changing `FERRAMENTAS_LIMITE` changes the list and invalidates the cache of the following runs, once.
