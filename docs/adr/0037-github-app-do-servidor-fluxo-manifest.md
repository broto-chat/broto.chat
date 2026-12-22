# 0037. Server GitHub App: manifest flow, minimum permissions and secrets in the vault

- Status: proposed
- Date: 2026-12-11

## Context

Agents need to act on the person's GitHub (branch, commit, pull request, comment) without using the personal
account or a long-lived token pasted by hand (#432, #433). A personal token gives access to everything the
person sees and leaves no trail separate from what they did themselves.

Note: number 0026 already belongs to the visual identity ADR, so this one is 0037.

## Decision

- **The server creates its own GitHub App through the manifest flow** (official GitHub documentation, "Creating a
  GitHub App from a manifest"). The person clicks "Connect GitHub", the server builds the manifest, GitHub
  asks for confirmation and returns a temporary code that the server exchanges for the app's credentials. The app
  is created in the chosen account or org and installed only on the repositories the person selects.
- **Short-lived installation token.** The server signs a JWT (RS256, up to 10 min) with the app's private key
  and exchanges it for an installation token (about 1 h). The token lives only in memory, never on disk,
  in a log or in a conversation with the model. If it leaks, it expires by itself.
- **Agents act on behalf of the app.** Branch, commit, PR and comment appear as the app. Every commit carries
  only `Co-authored-by: Claude Sonnet 5.5 <noreply@anthropic.com>`, never an agent name or e-mail.
- **Minimum permissions** (all others stay without access):

  | Permission | Level | Why |
  |---|---|---|
  | metadata | read | required by GitHub; lists repositories |
  | contents | write | create branch and commit |
  | pull_requests | write | open and comment on PRs |
  | issues | write | create and comment on issues |

  Out of scope, on purpose: administration, workflows, actions, secrets, org members and repository
  webhooks. Changing the list requires a new ADR or an amendment to this one. No automatic merge: the merge stays human
  or QA's, with the repository's `main` branch protection.
- **Secrets only in the vault (ADR 0011).** Private key (PEM), webhook secret, `client secret` and the manifest
  code stay encrypted in the vault. Never in a repository, `.env`, log, API response, screen or model
  context. The webhook secret is checked by HMAC SHA-256 in constant time on each delivery; a delivery
  without a valid signature gets 401 and is dropped. The manifest code is single-use and expires in 1 h; the
  `state` parameter is random, single-use, valid for 10 minutes and tied to the person and the workspace
  (anti CSRF).
- **Audit.** The trail records: app created, installation added or removed, installation token issued
  (without the value), each agent action (repository, type, PR or issue number, agent that asked),
  webhook refused and credential rotated or deleted. Never a secret's value.
- **Turn off and rotate.** The person can disconnect (deletes the credentials from the vault and asks GitHub to remove
  the installation) and rotate the private key. Only the server owner connects.
- **Requires a public URL.** GitHub needs to call the server (manifest redirect and webhook), so
  `PUBLIC_URL` must be a reachable https address. With `localhost` or a private address, the button is
  disabled and explains why.
- **Fallback without a public URL.** AI account and agents keep working. The person can create the app by hand and
  paste the ID and the private key into the vault (no webhook; the server polls instead of receiving). Simpler
  still, the MCP connector and the Claude Code bridge (ADR 0025) use the machine's own `gh`.

Note (manifest events): GitHub delivers `installation` and `installation_repositories` to every app and
refuses a manifest that lists them, so they stay out of `default_events`. Each requested event needs
the permission that covers it; the server checks this before building the manifest.

## Consequences

- What the agent did on GitHub is traceable and separate from the person; revoking is uninstalling the app.
- The private key is the most sensitive asset: whoever has it acts on all installed repositories. So it is
  vault only, never displayed and with rotation.
- A server without a public URL loses the automatic flow and gains more manual steps.
- The code PR (#435) goes through a security review before merge: state, webhook signature,
  no secrets in logs and permission scope.
