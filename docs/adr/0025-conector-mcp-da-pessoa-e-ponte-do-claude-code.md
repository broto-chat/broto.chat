# 0025. Person's MCP connector and Claude Code bridge

- Status: accepted
- Date: 2026-12-10

## Context

Two problems showed up testing broto with Claude.

- An agent with a Claude Code brain (the local CLI) only saw the CLI's own tools and the personal
  MCPs of whoever runs the app. Broto's tools (team management, tasks, conversations, vault,
  computer) did not reach it. That is why the main agent said creating agents "is not turned on".
- The person wanted to connect their own Claude to broto to operate and test the app through
  conversation, without opening the screen.

## Decision

**Bridge per run** (`/api/mcp/ponte`).
- When the agent's brain is `claude-code`, the engine generates a random 24-byte token for that
  run only. The token goes to the CLI through `--mcp-config` (an http server `broto` with
  `Authorization: Bearer`) and `--allowedTools mcp__broto`.
- The bridge exposes the tools the agent already has, except the files and commands groups, which
  Claude Code does on its own in the agent's folder.
- Each call goes through the same autonomy, approval and audit as any agent. The high
  `MCP_TOOL_TIMEOUT` lets the call wait for an approval.
- The token only exists in the process memory and is erased when the run ends.

**Person's connector** (`/api/mcp/pessoa` and `/api/mcp/pessoa/<token>`).
- In Settings › Connect to Claude, the person generates a personal `brt_` token, stored only as a
  hash. The screen shows the address and the command `claude mcp add --transport http broto <address>`.
- The server answers MCP JSON-RPC (initialize, ping, tools/list, tools/call) and calls its own
  API with that person's session. Tools: `ver_workspaces`, `ver_time`, `conversar`
  (sends the message and waits for the reply), `ler_conversa`, `decidir_aprovacao`, `decidir_proposta`
  and `historico_de_mudancas`.
- The connector never does more than the person would on the screen: the permissions and scope are theirs.
- `/.well-known/*` answers 404 in JSON, so clients that look for OAuth carry on with the token.

## Consequences

- An agent with Claude Code does team management, tasks and computer like the others, with the
  same control.
- An outside Claude (including a testing agent) operates broto through conversation, with the
  permissions of whoever generated the token. The token does not expire on its own; deleting it
  in the account cuts the access.
- The `brt_` token at the end of the address travels in clear text if the address is HTTP. Outside
  the local machine, use HTTPS only (Tailscale serve or funnel, or a domain). The screen warns when
  the address is `localhost`, which Claude in the cloud cannot reach.
