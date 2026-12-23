# 0100. Account limit recognized, tools in plain view and an error that reaches the owner

- Status: accepted
- Date: 2026-12-15
- Related: 0096 (bridge that waits), 0097 (desktop)

## Context

An agent on the person's own computer (macOS) stopped moving on the screen. Each run ended with
"Claude Code could not finish" and nothing else. In the server log, all the failures were the same CLI
output: status 429, `api_error: "usage_limit_reached"` and the text
"You've hit your weekly limit · resets Dec 16 at 7pm (America/Maceio)". The classifier did not see a
limit there ("hit your limit" required the words together and the 429 was not read), so it treated it
as a generic failure: no rotation to another account, no saying when it comes back.

In an earlier run, with no error, the agent answered that it had no screen tools. Claude Code defers
MCP tools behind a search when there are many; the model did not search and concluded they did not
exist. The system text also always described a Linux desktop, even on a borrowed Mac.

And the real reason for a provider failure only showed up in the log file, which almost nobody opens.

## Decision

1. **429 is a limit.** Status 429, `usage_limit_reached` or "hit your weekly/daily limit" become
   `limite_esgotado`; the account enters the rotation like any other limit.
2. **The return time spelled out.** "resets Dec 16 at 7pm (America/Maceio)" and "resets 7:30pm (UTC)"
   become `voltaEm`, in the time zone the CLI itself gives. Without a known time zone, there is no
   time.
3. **Broto tools always in view.** Claude Code runs with `ENABLE_TOOL_SEARCH=false`, and the system
   text says the tools appear with the `mcp__broto__` prefix.
4. **The computer as it is.** The system text describes the Linux desktop only on a Linux machine; on
   macOS and Windows it says these are the apps of whoever lent it and that the agent's browser is its
   own.
5. **The reason goes to the error report.** Every provider account failure goes into the workspace's
   error report, already without secrets and cut at 500 characters. The owner downloads the report in
   Settings › Workspace, and the chat's generic message points there. The chat still has no raw text.

## Consequences

- With the weekly limit hit and no other valid account, the chat says the limit ran out and when it
  comes back, instead of a failure with no reason.
- All of broto's tools enter the context of each Claude Code run: a few hundred more tokens each
  time, in exchange for the agent never thinking it does not have them.
- Reading the time depends on the format of the CLI text; if it changes, only the return time is
  lost, not the recognition of the limit.

## Account error details

- The provider's raw text (or the CLI output) stays in the `bruto` field of `ErroDeConta`, outside the
  message and the JSON, and only goes to the log passed through `redige`.
- The short message avoids the words of the engine's automatic retry: an account error does not clear
  up on its own in seconds. Through the HTTP API, only a refused key, an expired login and credit
  become an account error; the per-minute limit (429) and the server error stay as a temporary error,
  which the engine retries.
- In the spelled-out return time, a month earlier than today's is from next year, and only the time,
  already past today, is tomorrow. The time shown is in the workspace's time zone; without one, the
  server's (UTC).
