# Repository security

What protects broto.chat's code, releases and dependencies on GitHub, where each thing
is configured and how to change it. The why is in [ADR 0146](adr/0146-seguranca-do-repositorio.md).
To report a flaw, see [SECURITY.md](../SECURITY.md).

Almost everything here is GitHub configuration, outside the code: changing it requires being a repository admin and
is recorded in the organization's audit log. Whoever changes something updates this page the same day.

## In one line

Nothing reaches `main` without a PR and green CI, no published version can be replaced, the release
pipeline only runs code we know and pinned by SHA, and each published file has an attestation
of where and how it was made.

## The `main` branch

Ruleset **protected main** (Settings › Rules › Rulesets):

| Rule | What it does |
|---|---|
| No deletion | Nobody deletes `main`. |
| No force push | `main`'s history only grows. |
| PR required | Every change comes in through a PR, with conversations resolved. Merge commit or squash. |
| Required checks | The PR only goes in with the checks below green, coming from GitHub Actions. |
| CodeQL | A high or critical CodeQL security alert blocks the PR. |

Required checks: `lint`, `typecheck`, `test`, `auditoria de dependências`,
`migrações ida e volta`, `fronteiras entre pacotes`, `contrato do projeto`,
`licenças das dependências`, `varredura de segredos`, `revisão de dependências` and
`workflows seguros`. They are pinned to GitHub Actions: a status with the same name coming from
elsewhere does not count.

"Prints das telas" and "notch" are not required because they only run when certain files change.
If required, they would lock PRs where they do not run.

The PR asks for 0 approvals: today there is only one person maintaining, and GitHub does not let the author approve their
own PR. When a second person with write access joins, it goes up to 1 approval, with review by whoever
is in `.github/CODEOWNERS`.

**Exception:** the admin role can merge a PR with a red check (for example, a
vulnerability advisory with no published fix). Even the admin does not push directly to `main`.
Every exception carries the reason in the PR description.

## Version tags

A `v*` tag triggers the release, so it is protected in two rulesets:

- **immutable version tags**: a `v*` tag cannot be deleted, moved or rewritten, by anyone.
  A published version never starts pointing to other code.
- **only admin creates a version tag**: whoever has only write access to the repository does not trigger a release.

Got the tag wrong before the release published? Create the next version; the wrong tag stays.

## Release

`.github/workflows/lancamento.yml` is the most sensitive pipeline: it publishes what people install.

- **Minimum permission per job.** The workflow default is read-only. Only `publica`, `publica-mac` and
  `finaliza` write to the release, and only `imagem` writes to the package registry.
- **No cache in the release build.** A cache poisoned by another workflow does not enter what is
  published: dependencies come from `bun.lock`, downloaded on the spot.
- **Provenance attestation** (SLSA, signed by GitHub with Sigstore) for each file in the
  release and for the Docker image. It proves the file came from this repository, this workflow and
  which commit. How to check: [verificar-lancamento.md](verificar-lancamento.md).
- **Immutable release.** The release is born as a draft, receives the Mac files and is only published
  at the end, by the `finaliza` job. After it is published, GitHub does not allow replacing or adding
  files (Settings › General › Releases › immutable releases).
- **`lancamento-mac` environment** (Settings › Environments): holds the Apple secrets, only accepts
  `v*` tags and requires enrick-dev's approval on every release, with no exception for admin. The smoke
  test (Run workflow) does not go through it.

## GitHub Actions

Settings › Actions › General:

- **Only known actions.** GitHub's (`actions/*`, `github/*`) and a closed list:
  `oven-sh/setup-bun`, `pnpm/action-setup`, the `docker/*` ones for the image build and
  `ossf/scorecard-action`. Any other is refused before running.
- **Action pinned by SHA**, with the version in the comment (`@<sha> # v7.0.1`). GitHub refuses an
  action pinned by tag. Dependabot bumps the SHA and the comment together.
- **Read-only token** by default, and Actions does not approve PRs.
- **PRs from outsiders** (forks) only run CI after someone inside approves, on every PR, not
  just the first. Before approving, read the diff of `.github/`, `scripts/` and `package.json`.
- **Checkout without stored credentials** (`persist-credentials: false`): the token does not stay in
  `.git/config` for a later step or an artifact to carry away.
- The **workflows seguros** job runs [zizmor](https://docs.zizmor.sh) on every PR and flags an action without a
  SHA, broad permission, persisted credential, expression injection in a `run` and cache in a
  release.

### Adding a new action

1. Prefer one from GitHub or a `run` step.
2. If it is third-party: read the code, add the `owner/name@*` pattern in Settings › Actions ›
   General › Allow specified actions, and update the list above.
3. Pin it by the commit SHA of the version, with the version in the comment.
4. Give the job only the permission it uses.

## Secrets

- **Secret scanning with push blocking** (Settings › Code security): a push with a known token or
  key is refused before reaching GitHub. What is already in the history becomes an alert in
  Security › Secret scanning.
- CI's **varredura de segredos** job covers our own patterns (AI key, private key).
  It runs `bun scripts/varrer-segredos.ts` (no network) over the versioned files, except
  images, fonts, zips and lockfiles, and exits with 1 if it finds something. It prints only the file, the line and the
  rule, never the snippet found. A fake AI key is only accepted in `*.test.ts`; the other patterns
  apply in tests too. The patterns are assembled in pieces so the script does not flag
  itself.
- A release secret lives in the `lancamento-mac` environment or in the repository, never in the code, and
  no third-party action receives a secret.

Leaked a secret? Revoke first (at Apple, at the provider), then swap it on GitHub, then clean up.
Deleting the commit is not enough: the repository is public and has already been cloned.

## Dependencies

| Layer | When | What it blocks |
|---|---|---|
| `revisão de dependências` | On every PR | A new or updated dependency with a moderate or worse vulnerability. |
| `auditoria de dependências` | On every PR, on `main` and every Monday | A high or critical vulnerability in any `bun.lock` dependency. |
| `licenças das dependências` | On every PR | A license incompatible with AGPL-3.0. |
| Dependabot | Alert on the spot, version PR every Monday | Opens a fix PR for a known vulnerability. |

The `licenças das dependências` job runs `bun install && bun scripts/licencas.ts`, with no network: it reads each package's
`package.json` in `node_modules/.bun` and exits with 1 if any license is not in the
script's list (permissive ones and copyleft ones that AGPL-3.0 accepts in the same program). An undeclared
license is refused. In an SPDX expression, `A OR B` passes if one passes and `A AND B` only if all
pass. A package only enters `LIBERADOS` (released by hand) with the reason and the justification in the issue
that brought the dependency.

The rules for Dependabot PRs are in [AGENTS.md](../AGENTS.md).

## Code analysis

- **CodeQL** on every PR, on `main` and every Monday. A high or critical alert blocks the PR.
- **OpenSSF Scorecard** on `main` and every Monday: repository score on branch protection,
  pinned actions, permissions and dependencies. The result lives in Security › Code scanning and at
  [scorecard.dev](https://scorecard.dev/viewer/?uri=github.com/broto-chat/broto.chat).

## Reporting flaws

Private reporting is on (Security › Report a vulnerability). Response deadlines are in
[SECURITY.md](../SECURITY.md). Fix it in the advisory's private fork and publish the advisory together
with the version.

## Accounts

- **2FA required in the organization** (Organization › Settings › Authentication security). Whoever
  joins without 2FA is removed until they turn it on.
- Default member permission: read-only. Write access is given per repository.

## Check that everything is on

```sh
R=repos/broto-chat/broto.chat
gh api $R/rules/branches/main --jq '.[].type'           # deletion, non_fast_forward, pull_request, required_status_checks, code_scanning
gh api $R/rulesets --jq '.[].name'                      # the three rulesets
gh api $R/actions/permissions                           # allowed_actions: selected, sha_pinning_required: true
gh api $R/actions/permissions/fork-pr-contributor-approval   # all_external_contributors
gh api $R/environments/lancamento-mac --jq '[.protection_rules[].type]'
gh api $R --jq .security_and_analysis                   # secret_scanning and push_protection: enabled
gh api $R/immutable-releases                            # enabled: true
gh api orgs/broto-chat --jq .two_factor_requirement_enabled
```
