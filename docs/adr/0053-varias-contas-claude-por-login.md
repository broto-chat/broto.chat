# 0053. Multiple Claude accounts per login, each in its own folder, and the engine alternating between them

- Status: accepted
- Date: 2026-12-14
- Related: 0028 and 0029 (AI accounts), 0052 (the mascot PR, which also brings a migration)

## Context

AI accounts (0028, 0029) existed on screen and in the database, but the engine did not use them: it only read the old
vault keys (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) and the machine's Claude Code login.
Whoever installs broto.chat on their own server wants to sign in with their own Claude account (Pro or Max),
sometimes more than one, and does not want work to stop when one of them hits the limit.

Each person runs their own broto.chat and signs in with their own account. Anthropic does not allow a
third-party product to offer Claude.ai login, or to store or pass on that subscription's token. So the login is
Claude Code's own, and broto stays out of the token's path.

## Decision

1. **The login is `claude`'s.** "Add account › Claude account" runs `claude auth login --claudeai`
   in a new folder and shows the Anthropic address that `claude` prints. The person signs in on the
   Anthropic page and pastes the code; the server passes the code to `claude` through standard input and neither
   stores nor logs it anywhere. Only `https://` addresses of claude.ai, claude.com or
   console.anthropic.com are valid; any other is ignored, and without an Anthropic address the sign-in fails.
2. **One folder per account.** `<DATA_DIR>/contas-ia/<id>`, mode 700, used as `CLAUDE_CONFIG_DIR`.
   `claude` keeps its login there. broto never reads that folder. A new account goes into a
   temporary folder (`entrando-<id>`), which only becomes the account's folder when the login succeeds.
3. **Clean environment.** When running an account's `claude`, every key, token, address
   or cloud that would make `claude` think with another login is removed from the environment (`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`,
   `ANTHROPIC_BASE_URL`, `CLAUDE_CODE_OAUTH_*`, `CLAUDE_CODE_USE_*`, `CLAUDE_CONFIG_DIR` and the like).
   `BROWSER=none`, because there is no browser on the server: `claude` only prints the address.
4. **`claude auth status --json` confirms.** The account only exists with `loggedIn: true`, exit 0
   and `authMethod: claude.ai`. Email and plan come from there, validated. Anything else is a failure,
   and the attempt's folder is deleted.
5. **Sign-in limits.** At most 4 sign-ins at the same time on the server; each lasts 15 minutes;
   the code is up to 2000 characters, one line, with no space or control character; status and output
   time out after 10 seconds. Only whoever started the sign-in sees and continues it. The same Claude account (same
   email) cannot join the workspace twice. A sign-in that failed stays 5 minutes in memory, so
   the screen that asks later can learn the reason.
6. **Signing in again** uses the same folder. The screen checks the login of Claude accounts at most every
   10 minutes: without login it becomes "access denied"; with the login back, it goes back to "ready".
7. **Removing** runs `claude auth logout` (best effort) and deletes the folder when the Undo
   period ends.
8. **The engine alternates.** Each call asks the server for the account: the agent's pinned one, if any, or the
   first in the order that is ready (or whose limit has passed). Limit, credit, expired login or
   disconnected account mark the account and the call continues on the next one, with a "Switched to account
   X" step. An unavailable pinned account does not fall back to another. Without a provider account (or with all paused), the
   old path applies: vault key or machine login.
9. **API keys remain.** "Anthropic key" and "OpenAI key" join the same rotation,
   with the key in the vault as before.
10. **Effort** of the agent goes to Claude Code as `--effort` (low, medium, high).

## Consequences

- One server serves several accounts without mixing logins; each folder is isolated by mode 700 and by the
  clean environment.
- Use through the subscription follows each person's account rules. Since 06/15/2026, programmatic use of Claude
  Code counts against that subscription's Agent SDK credit.
- Restarting the server cancels sign-ins in progress (they are only in memory); ready accounts
  do not change.
- The `agentes.conta_ia_id` migration and the one from the mascot PR (0052) touch the same list: whoever lands
  later adjusts the relative indexes of the migrations test.
