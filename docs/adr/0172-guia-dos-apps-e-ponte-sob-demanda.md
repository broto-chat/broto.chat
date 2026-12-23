# 0172. Guide for each app in the catalog and on-demand app tools in the Claude Code bridge

- Status: accepted (guide and Datadog in #755; on-demand bridge, size cap and readable error in the next PR; warning on the Apps screen and default access still open)
- Date: 2026-12-17
- Related: 0007 (apps through MCP), 0025 and 0027 (Claude Code MCP bridge), 0041 (connector tools on
  demand), 0047 (trust in app tools), 0061 (official app reads), 0128 (robust connectors)
- Research: `docs/pesquisa/conectores-em-outros-agentes.md`

## Context

On a production server, every agent that used Claude Code stopped answering. The CLI exited with 1 and
`duration_api_ms: 0`, and the person saw only "could not finish". The reason was in stdout:

```
Prompt is too long · the request is ~1258408 tokens (limit 1000000)
```

The conversation had about 18 thousand tokens. The rest were tool definitions: the Datadog connection
brought 562 tools, about 1.4 MB. Three things added up:

1. **The catalog itself turned everything on.** The Datadog address came with `?toolsets=all` in all
   regions. Without the parameter, the server turns on only the `core` group.
2. **The Claude Code bridge defers nothing.** The engine only defers app tools in its own loop (0041).
   In the bridge, the whole kit goes (`motor.ts`, "the bridge list stays whole for now (#551)"), and
   `claudeCode.ts` turns off native search (`ENABLE_TOOL_SEARCH: 'false'`) because the model stopped
   seeing Broto's tools.
3. **The error vanishes along the way.** `classificaSaidaDeCli` keeps the CLI's raw JSON as the
   message, and the error report cuts at 500 characters. The JSON starts with token usage fields, so
   the cut falls before the reason.

The model also lacked a short text saying what each app does and how to use it. Today it sees only the
name and description of each tool, and when they are deferred it sees nothing.

## Decision

### The guide is the app's plugin

- Every app in the catalog (`CATALOGO_APPS`) has `guia: { indice, uso }`, required in the type.
  - `indice`: one line, up to 100 characters, with what the app covers. It goes in the prompt as an
    index, one line per connection, in the style of skills: the model knows the app exists without
    paying for the definitions.
  - `uso`: up to 500 characters, with how to use it and the cautions. It arrives together with the
    tools that the search finds for that app.
- The guide is written by us, from the app's official documentation. The `instructions` text that the
  server sends does not enter for a catalog app: it may talk about tools that we left out. For a
  custom app (`mcp`), the index is the connection's name and, if any, the server's `instructions`,
  trimmed and marked as outside text.
- Test in `packages/tipos/src/catalogoApps.test.ts`: every app has a guide within the limits, with no
  dash, with https documentation, and no catalog address uses `toolsets=all`.

### The catalog does not turn on groups that nobody asked for

- Datadog goes out with the default address (group `core`). Other groups come in through the person,
  with `?toolsets=` in the address, only the ones the team uses.
- It applies to every server with tool groups (GitHub with `X-MCP-Toolsets`, for example): the catalog
  starts with the smallest useful set.

### The Claude Code bridge now defers app tools

B was chosen. The bridge's `chama` already looks up the tool in the kit and applies autonomy, approval
and logging by the real tool, so the dispatcher only forwards the name, with no new permission rule.
It also does not depend on the Claude Code version on the server or on a marking that another MCP
client would ignore. A stays as an alternative if native search proves better.

Two shapes were weighed:

- **A: Claude Code's native search.** Turn on `ENABLE_TOOL_SEARCH` and mark Broto's tools with
  `_meta: { "anthropic/alwaysLoad": true }` in the bridge's `tools/list`. Broto's stay always in view
  (the reason we turned the search off), and the app ones wait behind the CLI's own search. Less code
  of ours. Needs confirmation that the CLI version shipped in the image respects the marking.
- **B: our own dispatcher.** The bridge exposes a fixed list: Broto's tools, `buscar_ferramentas` (the
  BM25 from 0041) and `usar_ferramenta(nome, argumentos)`. It works on any CLI version and on other MCP
  clients, and the list does not change during the run (the bridge is HTTP with no session, with
  `listChanged: false`).

In both, what does not change:

- Risk and approval are those of the real tool, never those of the dispatcher or the search.
- Only what is in the run's kit exists, already filtered by the agent's access. A name outside the kit
  is refused without saying more.
- The log, the conversation step and the usage show the real tool's name.

How it ended up: when the kit goes over the limit (60 tools or 100 thousand characters of definition),
the bridge carries Broto's tools, `buscar_ferramentas` and `usar_ferramenta`. Through the bridge, the
search returns, for each one found, the name, the description, the schema (up to 1,500 characters) and
the app's `guia.uso`. The prompt gains the "Connected apps" section, with one line per connection
(`guia.indice` and the total of tools). `ENABLE_TOOL_SEARCH` stays `false`.

### Protections around it

- **Size cap:** besides the count, the kit defers app tools when the definitions go over 100 thousand
  characters (`LIMITE_CARACTERES_PADRAO`), on any provider. A few tools with huge schemas also
  overflowed.
- **Readable error:** `classificaSaidaDeCli` keeps the error text first (`result`, `error`, `errors`)
  and the JSON afterwards, and "Prompt is too long" becomes the code `pedido_grande_demais`, which does
  not switch account or retry (another account would hit the same limit) and says what to do.
- **Warning on the Apps screen:** a connection with more than 80 tools shows the total and the size,
  and suggests removing groups.
- **Default access:** a new app does not enter as "write" for all agents by itself.

## Consequences

- A new Datadog connection fits in the context. Connections that already exist keep `toolsets=all`
  until someone edits the address; the Datadog guide and `docs/conectores.md` say how.
- A new app in the catalog does not compile without a guide, and the test holds the text size.
- The index costs one line per connection in the prompt, instead of all the definitions.
- With the on-demand bridge, a large app costs the index line and the tools that the search finds. To
  call an app tool, the model spends one extra turn on the search.

## Acceptance criterion for the bridge

A Claude Code agent with access to Datadog with all groups and to GitHub must answer normally, find
and call a Datadog tool going through the right approval, and have the first turn's `input_tokens` in
the tens of thousands.
