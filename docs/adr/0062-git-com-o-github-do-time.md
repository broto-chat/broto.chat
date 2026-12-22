# 0062. git and gh in agent commands use the GitHub linked to the team

- Status: accepted
- Date: 2026-12-14
- Related: 0054 (GitHub tools through the app), 0061 (official apps)

## Context

With GitHub linked, the agent read code and opened PRs through the connector. But to clone, test and
push commits from the machine, it needed a GitHub key in the vault. The connector's login
stayed only in the connector. A development agent stopped a task waiting for that key, and the
person did not understand why "its GitHub" was not enough.

## Decision

1. **The agent can use the credential** when it writes ("write" access) on an official
   GitHub connection. An official connection is the catalog's, at the vendor's address, or the broto app (ADR 0061).
   The credential is the connection's:
   - through the broto app, the installation token;
   - through a token, the stored token, without the "Bearer";
   - through OAuth, the access token.
   - Basic (email and token, from Atlassian) does not work for git and is left out.
2. **Only when the command calls `git` or `gh`,** `rodar_comando` adds to the environment:
   - a credential helper only for `https://github.com`, which reads the token from a variable. The token does not
     go in an argument or a file;
   - the swap of `git@github.com:` for https;
   - `GIT_TERMINAL_PROMPT=0`;
   - `GH_TOKEN` and `GITHUB_TOKEN` for `gh`, unless the agent brought its own from the vault.
3. **The token never appears:** the output and the audit trail replace the value with ••••, and the trail records "team
   GitHub" among the secrets used.
4. The `rodar_comando` description says git and gh are already included, with no key in the vault.
5. **The whole team knows this** (0.2.4 addendum): with official GitHub linked, every agent's
   instructions say git and gh work in the terminal, including on a private repository. Before, Seiva, which
   does not run commands and does not see the `rodar_comando` description, told the person to put a key in the vault.
6. **The installer puts `git` on the VPS,** at install and on `--atualizar`, if it is not there yet.

## Consequences

- Running commands still requires the "commands" access. Whoever has that access and writes to GitHub
  clones, commits, pushes and opens a PR with the same login as the connector.
- An agent with commands can read the token from inside the command, as it can already read a vault key it
  receives. That is why the token only goes to whoever can write to GitHub.
