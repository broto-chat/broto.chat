# 0054. GitHub tools for agents through the broto app or a personal token

- Status: accepted
- Date: 2026-12-14
- Related: 0037 (the server's GitHub app), 0047 (trust in MCP app tools)

## Context

The GitHub app (0037) was already created by manifest, installed and issued an installation token, but nothing used it:
there was no screen or tool for the agents. Whoever installs broto on a customer's server wants
two entry points: an app with access only to the chosen repositories and organization, and, to start quickly
(or without a public address), the classic or fine-grained personal token.

## Decision

1. **The tools are those of the GitHub MCP server** (`https://api.githubcopilot.com/mcp/`), the same
   as in the catalog. No custom tool for issue, PR or code.
2. **Through the app:** once the app is installed, the server creates a `GitHub (app do broto)` connection with
   `github-app` authentication, one per workspace, released to the agents like any new connection (writing asks for approval).
   The engine requests the installation token when opening the client; the token lasts about 1 h, is renewed
   when 15 min remain and is kept only in memory. Remote clients are reopened every 10 min, so they never
   hold an expired token.
3. **The app token only goes to GitHub.** The engine refuses to open a `github-app` connection whose address
   is not `https://api.githubcopilot.com`; the route refuses to change the address or paste a token into it, and only the catalog's
   GitHub accepts this authentication type, after the app is installed.
4. **Through a personal token:** the catalog connection with a token, as before. The hint explains the fine-grained one
   (chosen repositories; Contents, Issues and Pull requests) and the classic one (`repo`, `read:org`).
5. **Screen:** Settings › GitHub creates the app (on the account or in an organization), installs, tests (lists the
   repositories), disconnects and leads to the personal token. Only the server owner connects the app. The return
   from GitHub lands on `/w/<ws>/ajustes/github`.

## Consequences

- The agents act on GitHub as the app (`broto-xxxx[bot]`), with the installation's permissions.
- Uninstalling on GitHub or disconnecting here makes the connection fail and stay in error until the app is back.
- The app needs a public https `PUBLIC_URL`; without it, the personal token remains.
