# 0181. Import from a private repository through the team's GitHub app

- Status: accepted
- Date: 2026-12-17
- Related: 0101 (skills by GitHub link), 0108 (bringing agents from Claude Code)

## Context

Skills by link (0101) and the Claude Code team by link (0108) read only public repositories, without a
token. A team's skills and subagents usually live in the company's private repository, and the GitHub
app linked to the team already reaches that repository. The alternative was to pick the folder on the
computer, which only works for whoever has the project cloned.

## Decision

1. **Tokenless first.** Reading starts anonymous, as before. A public repository still spends and
   exposes no credential at all.
2. **With the team's token only when needed.** If GitHub answers 404 (which it answers for a private
   repository without an account) or cuts off by quota, the server tries again with the GitHub token
   linked to the team (`tokenGithubDoTime`: GitHub app, token or OAuth of an official connection). The
   token goes only to `api.github.com` and `raw.githubusercontent.com`, and the link still does not
   choose the host.
3. **The preview says so.** The response carries `comAppDoGithub`, and the screen shows "read with the
   team's GitHub app". Without access, the error says to link the app to the team or give it access to
   the repository.

## Consequences

- Whoever can import skills reads what the team's GitHub reaches, only through the skills paths and
  `.claude/`. It is the same reach that agents with GitHub enabled already have.
- A wrong link to a nonexistent public repository costs one extra query, with a token.
