# 0231. Account usage windows come from the Claude Code stream

- Status: proposed
- Date: 2026-12-24
- Complements [0028](0028-varias-contas-de-ia-ordem-de-uso-e-failover.md) and [0053](0053-varias-contas-claude-por-login.md)

## Context

0028 asks for the week and 5 h usage of each account, with percentages only when the provider gives
them. Claude Code prints, in its `stream-json` output, a `rate_limit_event` with the used fraction and
the reset time of both windows. Its `json` output carries only the final result, and broto never
reads the account's login to ask the provider directly (0053).

## Decision

1. The engine runs Claude Code with `--output-format stream-json --verbose` and reads only two kinds of
   line: the result and the rate limit event.
2. The last reported percentage of each window is stored per account (`ai_account_windows`). A window
   whose reset time has passed shows no percentage.
3. `GET /ai-accounts/usage` returns, per account, runs and tokens measured by broto in the last 5 h and
   7 days, the reported percentages and the agents that use it (pinned, or with a run in 7 days).
4. On failure, only the result line and lines that are not JSON reach the error text. The rest of the
   stream is the conversation and never goes to a log.
5. A refused window gives the return time when the message has none.

## Consequences

- Accounts with an API key, Codex accounts and the server's own login show measured numbers with no
  percentage.
- Measured tokens belong to the last account of each run: a run that switched accounts counts in the
  one that finished it.
- If the CLI changes the event, the percentage disappears and the rest keeps working.
