# 0101. Skills from a GitHub link

- Status: accepted
- Date: 2026-12-15
- Related: 0031 (skills), 0099 (bringing and taking the team)

## Context

Skills in the SKILL.md format circulate in GitHub repositories: a repository with one folder per
skill, or a loose SKILL.md in a project. Until now Broto only imported one file at a time,
downloaded by hand. Anyone arriving with a collection of skills had to download and upload them one
by one.

## Decision

1. **One link is enough.** In Library › Skills, "From GitHub" accepts the link to a repository, a
   folder (`/tree/ref/caminho`), a file (`/blob/...`) or the raw address
   (`raw.githubusercontent.com`). With no ref, the repository's main branch is used.
2. **Preview before creating.** The server lists the SKILL.md files it found (up to 50 per link),
   reads each one and shows name, title and description. Whatever already exists in the team is
   marked and left out; whatever could not be read appears with the reason. The person chooses which
   ones to import.
3. **The server only talks to GitHub.** Calls go to `api.github.com` and
   `raw.githubusercontent.com`, built from the owner and repository that pass through a narrow rule;
   the link does not choose the host, does not follow redirects and does not leave the repository.
   Each SKILL.md is up to 60 KB. Public repositories only, no token.
4. **The source is recorded.** The import goes into the history with the source and the names.

## Consequences

- Without a token, GitHub rate-limits requests (the preview spends two per link); when that happens,
  the message asks to try again later. A 403 or 429 in the middle of reading ends the import with
  what was already read: the rest would fail the same way and each attempt would spend more of the
  requester's quota.
- A skill's scripts and attachments stay out: Broto keeps the text the agent follows.
