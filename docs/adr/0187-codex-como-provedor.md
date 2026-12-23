# 0187. Codex as a provider

Date: 2026-12-17 · Status: accepted (follows ADRs 0025, 0028, 0029, 0053, 0085, 0100, 0162 and 0174)

## Context

Broto runs agents with Claude Code and with models through an API. Whoever subscribes to ChatGPT has Codex, OpenAI's code CLI, and had no way to put that plan to work for the team. Codex was not tested with a login in this decision: the behavior below comes from the help and the binary itself (`codex-cli 0.179.0`).

## Decision

- **Provider `codex`**, next to `claude-code`, with `CODEX_BIN` (default `codex`) and model `padrão`.
- **How it runs:** `codex exec --json --skip-git-repo-check --ephemeral --ignore-user-config -`, in the agent's folder.
  - The request goes through standard input, which closes right after: Codex waits for the input to end before starting.
  - The reply comes from the `-o` file.
  - Usage comes from `turn.completed`, and the input cache counts at 10%, as in Claude (ADR 0162).
  - Codex's own apps, plugins, browser and computer use are off. The installer's configuration is ignored.
- **Broto bridge (ADR 0025):** the `broto` MCP server enters through `-c mcp_servers.broto.*`, with the token in an environment variable (`bearer_token_env_var`), never on the command line, and a 30 minute wait per tool.
- **Own terminal (ADR 0085):** Codex cannot turn off only the terminal. So it runs under its own protection:
  - agent with a machine: `-s read-only`, and files and commands go through Broto's tools;
  - without a machine: `-s workspace-write` with network, only in the agent's folder.
- **Accounts:** one folder per account as `CODEX_HOME`, with Codex's own login (ChatGPT device code), or an OpenAI key passed in `CODEX_API_KEY`. The outside login (`OPENAI_API_KEY`, `CODEX_*`) is removed from the environment when the account belongs to Broto.
- **On-demand install:** Codex is not in the image (the Linux package is close to 430 MB). In AI and usage, whoever manages the AI keys installs it with a button: `npm install -g --prefix <dados>/ferramentas/codex @openai/codex@<pinned version>`, without root, on Docker and on the VPS. Without `codex` in the PATH and with `CODEX_BIN` at the default, the engine, the login and the version use this copy.
- **Errors:** "Not logged in" becomes a disconnected account and "You've hit your usage limit" becomes a limit (ADR 0100). The next account enters the rotation.

## Consequences

- Agents with Codex use the ChatGPT plan of whoever registered the account, with the same autonomy and approval rules as Broto.
- Without a login test, the first real use may reveal differences in the output format. The adapter reads the minimum (last message file, usage and error) to get little wrong.
- Codex's own terminal, when allowed without a machine, is confined to the agent's folder by its own protection, not by Broto.
