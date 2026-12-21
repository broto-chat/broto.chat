# 0162. Claude Code context ceiling and the cache in the usage count

Date: 12/17/2026 · Status: accepted (continues ADR 0160)

## Context

Each turn of an agent in Claude Code is a new `claude -p`, and the context grows inside the execution, with each tool called. A background job runs up to three hours (ADR 0122). With a 1M model, Claude Code only compacted near the whole window, and each step reread everything up to there.

The usage count for this provider also read only `input_tokens`. In a long execution, almost all input comes from the cache (`cache_read_input_tokens`, `cache_creation_input_tokens`), so Claude Code usage and estimated cost came out far below the real one. The API provider already counted the cache.

## Decision

- Claude Code receives `CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000`: it compacts on reaching 200K, whatever the model. Whoever already sets the variable in their own environment keeps their value.
- Claude Code input counts the cache like the API's: writing is worth 1.25× the input and reading is worth 0.1×.

## Consequences

- Long executions get cheaper and faster per step; the start of a very long execution arrives summarized, not word for word.
- Claude Code usage on the cost screens goes up, because it now counts what was already spent. Comparing with before this version misleads.
- A per-agent ceiling, chosen on the screen, is left for when someone needs more than 200K in an execution.
