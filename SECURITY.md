# Security

## How to report a vulnerability

Do not open a public issue for a security flaw. Use GitHub's private report:
**Security › Report a vulnerability** in this repository
(https://github.com/broto-chat/broto.chat/security/advisories/new).

Tell us what you saw, how to reproduce it and the impact. Do not include credentials or other
people's information in the report.

## What to expect

- We confirm receipt within 3 business days.
- We give an initial assessment within 7 days.
- We fix first what exposes sensitive data, another workspace's data or command execution.
- We disclose after the fix, crediting the reporter if they want.

## Supported versions

Only the latest published version receives fixes.

## What is in scope

The server, the web app, the desktop app, the agent engine, the vault, sessions, single sign-on
(SSO/SCIM) and the MCP bridge. Out of scope: third-party services that broto.chat calls and
attacks that need physical access to the person's computer.

## How we take care

- Anything sensitive stays encrypted in the vault and never goes through the model (ADRs 0011 and 0016).
- CI scans the repository and audits dependencies on every pull request.
- Dependencies are updated every week (Dependabot) and the code goes through automatic analysis
  (CodeQL).
- A change that touches authentication, the vault, sessions or permissions gets a security review.
- `main` only changes through a pull request with green CI, a published version cannot be replaced
  and every file of a release carries a provenance attestation. The details are in
  [docs/seguranca-do-repositorio.md](docs/seguranca-do-repositorio.md).
