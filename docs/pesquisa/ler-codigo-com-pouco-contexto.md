# How other projects read code spending little context

Research from 2026-12-17, basis of ADR 0160. Read in each project's code, at the version of the day.

## OpenCode (coding agent)

- Content search with ripgrep: up to 100 results, line cut at 2,000 characters, 30 s limit, a cut warning that asks for a more exact path or pattern.
- Search by name (glob) and reading with `offset` and `limit`: up to 2,000 lines or 50 KiB per read; the description says to use grep to find the passage in a large file.
- Large output goes to a file; the model gets the end and the path.
- A read-only subagent (`explore`) does the scattered research and returns only the conclusion.
- Code Mode: a script calls the tools, and the middle results do not enter the context.
- Background compaction near the limit, keeping paths, symbols and exact errors.
- No graph, index, embeddings or LSP.

## OpenBot (agent manager)

- It has no code tool of its own: it hands the work to coding CLIs (Codex, Claude Code, OpenCode, Pi, Gemini). Even its own endpoint runs underneath one of them.
- It saves on what it puts in the context itself: 11 fixed tools and the rest behind `tool_search` (local keyword) and `tool_call`; strong search already brings the schema, to save a step.
- Layered instructions (fixed first, because of the cache), detailed guidance only when the tool is searched.
- A CI check measures the instructions, tools and catalog in bytes, and fails when they grow.
- It turns off the skills and tools of the CLIs that are of no use inside it (about 1,050 tokens per request in Codex) and measures with real turns.
- It compacts before the prompt cache expires in large conversations.

## Another team chat with agents

- With a coding CLI, reading stays with the CLI, with a context ceiling per agent (200K in automatic for Claude Code and Codex) and the project configuration turned off.
- With an API brain: `search_files` (like grep, with glob, regex, context, 50 results, skips hidden files, `node_modules`, binaries and files that look like secrets), `read_file` (cut at 40 thousand characters, no excerpt) and `list_files`.
- It has embeddings (pgvector) for messages, memory, issues and workspace files, but not for code, by written decision: the content is code and addresses, and indexing would cost more than it saves.
- On-demand tools: a fixed core, a judge picks the groups of each run, the rest behind `find_tools` (local BM25) and `use_tool`. It started from a measurement: 105 tools, about 48 thousand base tokens per step.
- On-demand context (wiki and memory with a character limit), compaction with a summary and `save_how_to` so the agent does not rediscover what it already solved.

## What the three have in common

None builds a graph of the code. The saving comes from searching and reading with a limit and pagination, from delegating research (subagent or CLI) and from keeping small and stable what the app itself puts in the context.
