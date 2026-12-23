# 0085. Claude Code commands go through broto

- Status: accepted
- Date: 2026-12-15

## Context

An agent with a Claude Code brain runs `claude -p` with `--permission-mode acceptEdits`. In that
mode, with nobody at the terminal, Claude Code's own Bash refuses every command that is not allowed
with "This command requires approval". The approval request never reaches the conversation, so
`git clone`, `gh auth status` or `npm install` simply do not run. The MCP bridge also hid broto's
`rodar_comando` from Claude Code, which is the path that carries the team's GitHub (ADR 0062), runs
on the agent's machine and goes through autonomy and approval requests.

Even if Bash ran, it would run in the agent's folder on the server, and not on its computer.

## Decision

1. **Terminal through broto.** The bridge always offers broto's `comandos` tools (`rodar_comando`,
   `processo_iniciar`, `processo_ver`, `processo_parar`), and Claude Code receives
   `--disallowedTools` with its own terminal (`Bash`, `BashOutput`, `KillShell`).
2. **Files where they are.** Without a machine, Claude Code keeps its own file tools in the agent's
   folder. With a machine, those are also turned off and files go through broto's tools (ADR 0083),
   because they are on the agent's computer.
3. The prompt of an agent with Claude Code says this in one line.

## Consequences

- Claude Code commands ask for approval in the conversation like any agent's, "always approve"
  applies, and the GitHub linked to the team works without a key.
- The interactive Claude Code terminal is lost (live output, a shell that persists between
  commands); `processo_iniciar` covers the long commands.
- A new Claude Code terminal tool has to be added to the list to stay turned off.
