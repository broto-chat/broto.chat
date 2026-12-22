# 0146. Repository security: protected main, immutable versions and a closed release pipeline

Date: 16/12/2026 · Status: accepted

## Context

The repository is public and what comes out of it goes to people's computers and servers: the app
updates itself from the releases. Until now, `main` accepted direct push and force push, a
`v*` tag could be deleted and recreated pointing to another commit, the release pipeline had
write access to the repository in every job, used cache and actions pinned by tag, and the
`lancamento-mac` environment had no rule at all, although the workflow said it asked for approval.

The risk is not only an outsider: it is a stolen maintainer account, a compromised third-party
action (a tag moved to malicious code) or a fork PR that runs code in CI.

## Decision

- **`main` only changes through a PR with green CI.** A ruleset with no deletion and no force push,
  mandatory PR with resolved conversations, required checks pinned to GitHub Actions and CodeQL
  blocking high alerts. The admin can merge with a red check, never push directly. Required
  approval stays at 0 while there is only one maintainer.
- **A published version does not change.** A `v*` tag with no deletion or move, only admin creates,
  and an immutable release. The release starts as a draft and is published by the `finaliza` job
  when it is complete.
- **The pipeline only runs code we know.** A closed list of actions, all pinned by SHA, minimal
  permission per job, checkout without stored credentials and a release build without cache. zizmor
  checks the workflows on every PR.
- **Verifiable provenance.** Each release file and the image carry a GitHub provenance attestation
  (SLSA, Sigstore), besides the `SHA256SUMS` and the minisign signature (ADR 0072).
- **The Mac environment asks for approval** and only accepts `v*` tags, with no exception for admin.
- **A fork PR only runs CI with approval**, on every PR.
- **Secrets and dependencies:** secret scanning with push blocking, Dependabot with fix PRs,
  dependency review on the PR, besides the audit and licenses that already existed.
- **OpenSSF Scorecard** measures the repository every week.
- **Mandatory 2FA** in the organization. Wiki turned off (it was empty and is one more place to edit).

What is turned on and how to change it: [docs/seguranca-do-repositorio.md](../seguranca-do-repositorio.md).

## Consequences

- Every release waits for approval in the `lancamento-mac` environment before the Mac job.
- A new action needs to enter the repository list and be pinned by SHA, otherwise the workflow does
  not even start.
- A wrong release is not fixed by swapping a file: the next version goes out.
- Dependabot starts opening PRs for action SHAs, with the version in the comment.
- Outside contributors wait for approval to see CI run on the PR.
- Left out, for now: mandatory signed commits (requires a signing key on every machine that makes
  commits) and mandatory PR approval (there is only one maintainer). Both come in when there is a
  second person with write access.
