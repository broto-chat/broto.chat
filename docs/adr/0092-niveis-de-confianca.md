# 0092. Confidence levels per project: the loop only gets automated after proving itself

- Status: accepted
- Date: 2026-12-15
- Related: 0087 (contract), 0089 (high-confidence loop), 0090 (proofs)

## Context

The big gain with many agents comes from letting them merge their own PRs, but automating a bad loop
only multiplies the error and the cost. The right order is: rule, cleanup, verification, and only
then automation. We needed a way to say, per project, how much confidence the loop already deserves,
and a lock that the agent itself cannot loosen.

## Decision

1. **Level in the contract** (`confianca.nivel`): 0, the person reviews everything; 1, the person
   reviews the proofs; 2, merges on its own with gates and proofs; 3, merges on its own with gates.
   Without a level, 0 applies.
2. **The contract of the remote's main branch applies**, read after a `git fetch`. Raising the level
   on the agent's branch changes nothing: the level only changes when a person merges `broto.json`.
3. **Merging (`gh pr merge` or the app's `merge_pull_request`) requires, besides the contract
   passing:**
   - level 2 or 3, and gates in the contract;
   - at level 2, a proof attached to the task besides the contract's own;
   - the loop proven in the last 30 days of the main branch: at least 10 deliveries, up to 2%
     reverts ("Revert ..."), and at least 5 recorded verifications, with 80% passing.
   Otherwise, the PR is not merged, and the agent receives the reasons and the request to call the
   person.
4. **Every verification becomes an event** (`contrato.verificado`, with repository, branch, commit,
   whether it passed, rules and gates that failed): it is the basis of the metrics and of readiness.
5. Fixes what was missing from ADR 0090: a verification that passes inside a task attaches the proof
   "O contrato do projeto passou".

## Consequences

- A new project starts at level 0 and only merges on its own after weeks of healthy deliveries.
- Reverts are measured by the commit title; reverting "by hand" with another title does not count.
- The GitHub app only merges a branch that the agent itself checked, because it is the check that
  says where the repository folder is.

## Known limits (security review, 2026-12-15)

broto's locks are a firm warning for an agent that follows the rules, not a barrier against an agent
that wants to get around them. The real barrier is the **remote's branch protection** (mandatory
review by a person and green CI before merging into `main`), which the agent cannot change with the
token it uses. What the code does and does not do:

- **The `gh` lock is a pattern on the command text** and lets through: `bash -c "gh pr merge"`, an
  absolute path (`/usr/bin/gh pr merge`), `gh -R owner/repo pr merge`, `gh api -X PUT .../merge`, a
  script saved in a file and `git push origin HEAD:main`. None of these is blocked by broto.
- **Level, history and PR files come from GitHub, not from the clone's git.** To merge (`gh pr merge`
  or `merge_pull_request`), the server reads, with the GitHub token tied to the team, the main
  branch's `broto.json`, the commits of the last 30 days and the PR files. Forging
  `refs/remotes/origin/main` or swapping `origin` changes nothing; an `origin` that is not GitHub
  denies the merge. Without a token, or with GitHub down, it denies (fails closed). A PR to a branch
  other than the main one, and a PR that changes `broto.json`, the ratchet, the function map, the
  proofs or `.github/` (including by renaming), are never merged on their own, at any level. The
  verification must be of the commit that GitHub has at the tip of the PR.
- **Merging through the app requires the verification of the same commit** (`merge_pull_request` only
  passes if `verificar_projeto` passed on the current commit of the branch folder), at any level and
  even without `broto.json`. The log is in the server's memory, not the agent's.
- **The gates are commands from `broto.json`, but they run over PR files** (scripts, tests): a PR
  that weakens a script called by a gate passes the gates. That is why merging on its own only holds
  where the remote's review and CI also exist.
- The verification log lives in server memory: restarting erases it, and the agent checks again.

That is why level 2 or 3 should only be turned on in a repository with branch protection on the
remote. Whoever decides the scope of that protection is the account owner.

## The trust files (December 2026)

Besides `broto.json`, the ratchet, the function map, proofs and `.github/`, PRs that touch
`broto.desempenho.json`, `docs/provas/`, `scripts/prova*` and `scripts/verificar*`, and the ratchet,
map and performance paths that the contract points to, never merge on their own: whoever changes the
contract cannot be the one who approves it.
