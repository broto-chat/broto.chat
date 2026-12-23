# 0156. Independent verifier: whoever wrote the PR does not give the verdict, and the verdict belongs to the content

- Status: accepted
- Date: 2026-12-17
- Related: 0089 (high-confidence loop), 0092 (confidence levels)

## Context

In the ADR 0089 loop, whoever checks the work is the same agent that wrote it, and the check is
tied to the commit. Teams that run thousands of agent PRs a month ask for more before letting a
PR merge by itself:

- **A verdict from someone who did not write the code.** The author tends to confirm their own hypothesis and the
  description they wrote themselves. Green CI and an approving bot are not a verdict: someone needs to run
  the gates again, prove the behavior and read the diff distrusting the PR description.
- **The verdict tied to the content, not to the commit.** A clean rebase onto main changes the commit
  without changing what the PR does and should not require another verification. A content change should.

## Decision

1. **Tool `verificar_pr`** (commands group, high risk, like `verificar_projeto`). Whoever
   verifies is another agent on the team, triggered like any other work: the author asks a colleague in the
   conversation or in a task, or the person and the PM choose. broto does not draw the verifier. The
   verifier prepares a copy of the PR branch (`preparar_copia` with `base` at
   `origin/<PR branch>`) and runs `verificar_pr` with the folder, the PR number, the verdict (approves or
   rejects), the reason, the diff audit (what it really does, file by file, and where it
   differs from the description) and the behavior proof (what ran and what it saw).
2. **What the tool checks before recording.** It reads the PR on GitHub with the team token (as
   in ADR 0092): the copy must be at the commit GitHub has at the tip of the PR and with no change outside
   a commit. It runs the contract and the gates again on the copy. An "approves" with the contract failing is
   recorded as "rejects", with the gates that failed in the reason.
3. **What is recorded.** The verdict, in server memory, tied to the repository and to the
   PR patch-id. The event `contrato.verificado` with `papel: 'verificador'`, who verified
   (`verificadorId`, `verificador`), the PR number, the commit, the patch-id, the verdict, the reason and the
   gates that failed. The author's verification gets the same fields with `papel: 'autor'`. Inside
   a task, the verification becomes the proof "Independent PR verification", with the audit and the
   behavior proof. This proof does not count as the level 2 proof, which remains the work's.
4. **Patch-id instead of commit.** The patch-id is the one from `git patch-id --stable`: it ignores line
   numbers, object ids and whitespace, and does not depend on file order. broto computes it on the server,
   with the same calculation as git, over the diff GitHub returns for the PR. The author's verification
   also stores the patch-id of the branch diff against main. On merge, the author's verification counts at the commit
   GitHub has on the PR **or** at a commit with the same patch-id; and the verifier's verdict counts
   with the same patch-id. A clean rebase keeps both; a content change requires another
   verification. If reading the GitHub diff failed: deny (fail closed).
5. **Who is the author, by what the server sees, not by what the agent declares.** The GitHub token is
   one for the whole team, and the author of the commits is whatever the clone says, so neither works. The authors
   of a PR are:
   - whoever created the PR branch with `preparar_copia`;
   - whoever tried to open the PR through broto (`gh pr create` or `gh pr ready` through `rodar_comando`, or
     `create_pull_request` of the app), even if the gate blocked it;
   - whoever ran `verificar_projeto` on the PR branch or on a commit with the same patch-id: checking
     as the author is saying the work is yours;
   - whoever asks to merge.
   The author who runs `verificar_pr` on their own PR is refused. On merge, broto recalculates the authors
   and only accepts the most recent verdict from someone not among them.
6. **Where it becomes required: levels 2 and 3.** Merging by itself (`gh pr merge` or `merge_pull_request`
   of the app) requires, besides everything from ADR 0092, an approving verdict from an independent verifier
   for the PR patch-id. If missing: the PR does not merge, and the agent is told what to do (ask a colleague
   who did not write the code to run `verificar_pr`). A rejecting verdict holds the merge with the
   reason. At levels 0 and 1, nothing changes: the person merges, and the verdict only shows up for them.
7. **Whoever is already at level 2.** Still needs the proof attached to the task and the proven loop; what
   changes is that the PR no longer merges with only the author's check. Level 3 also starts to require
   the verifier: without attached proofs, the independent verdict is what stands between the author and the
   merge. The level does not change by itself; whoever does not want the verifier lowers the level in the main
   `broto.json`.
8. **The prompt of whoever runs commands** says, briefly: at levels 2 and 3, the PR only merges with the verdict
   of another agent; whoever verifies does not touch the code and gives the verdict with the reason.

## Consequences

- Each PR that merges by itself costs a second run of the gates, by another agent. The priority queue from
  ADR 0093 absorbs this; a repository with slow gates feels it more.
- The verification metric from ADR 0092 now also counts the verifier's (the `ok` field is the
  contract on their copy).
- A PR whose branch changes content after the verdict goes back to requiring verification, even if the change
  is small: that is the price of not trusting the author to say what is small.

## Known limits (security review, 2026-12-17)

The limits of ADR 0092 apply: the locks are a firm warning for those who follow the rules, and the real barrier
is the remote's branch protection. About the verifier:

- **Authorship only by what broto sees.** A branch created by hand, a PR opened by a command that escapes the
  `gh` pattern (the same ones from ADR 0092) and a commit pushed outside `rodar_comando` or by a
  command that hides `git push` leave no authorship trace.
  An agent that wrote the code this way and then runs `verificar_pr` passes as a verifier.
- **The verifier is not barred from touching the branch.** If they push a commit to the PR, the patch-id
  changes and their verdict stops counting. Since authorship by `git push` (below), a push seen in
  `rodar_comando` also makes them the branch author; a push outside broto still does not.
- **"Another agent" is another identity in broto, not another model nor another AI account.** Two agents
  with the same provider and the same instructions can err in the same way.
- **The verifier's gates run over the PR files**, like the author's: a PR that weakens
  a script called by a gate passes both. The diff audit is what can catch this, and it
  is agent text, not a check.
- **Audit and proof are declared**, not verified: broto requires that they exist and stores them in the
  task, but does not know whether the verifier actually read the diff or ran what they say.
- **The author's patch-id comes from their clone** (the diff against `origin/HEAD` of the folder), which they can
  forge. That is why the verifier's verdict is checked against the patch-id of the diff GitHub
  returns, computed on the server, and not against the clone's.
- **A context change counts as a change.** The patch-id includes the context lines of the diff: a
  rebase that changes the lines around an altered hunk requires another verification, even without
  conflict.
- Verdicts and authorship stay in the database (see the update below) and are valid for 6 hours. The author's own
  check (`verificar_projeto` passing on the commit) stays in server memory, as in
  ADR 0089: after a restart, the author runs `verificar_projeto` again before merging.

## Update: verdicts and authorship in the database (2026-12-20, #748)

- **Two tables** (migration 71): `pr_autoria` stores who is the author of a PR, by repository and by
  place (`ramo:<branch>` or `patch:<patch-id>`), with the role (`criou_ramo`, `abriu_pr`, `conferiu`,
  `pediu_juntar`), the PR number when known, and the first and last time. `pr_vereditos` stores
  each verdict: repository, number, branch, patch-id, commit, verifier, whether it approves, reason,
  audit, proof, when and until when it is valid. The queries live in the `verificacoes` domain of
  `packages/db`.
- **The engine reads and writes there**, no longer in memory: `preparar_copia`, `gh pr create|ready|merge`,
  `create_pull_request` and `merge_pull_request` of the app, `verificar_projeto` and the merge request mark
  authorship; `verificar_pr` stores the verdict; merging recalculates the authors and queries the verdicts in the
  database. A restart neither drops a valid verdict nor forgets who wrote the PR.
- **No lock changes.** It is valid for 6 hours (`vale_ate`, stored together). Fail closed: no GitHub diff,
  no patch-id, deny. The verdict's patch-id is the one from the diff GitHub returns, computed on the
  server. The author who runs `verificar_pr` is refused, and on merge only the most recent verdict
  from someone not among the authors counts.
- **Stricter in two points.** The verdict is only valid in the team where it was given (before, the memory was
  one for the whole server). Authorship is read from all teams on the server: being an author in any one
  is enough for the verdict not to count.
- We store all verdicts, not only the last of each verifier: the history serves the panel, and the
  query still picks the most recent.

## Update: broto triggers the verifier by itself (2026-12-20, #748)

Replaces the "broto does not draw the verifier" of item 1.

- **When.** An agent tries to merge (`gh pr merge` or `merge_pull_request` of the app) in a repository
  with a level 2 or 3 contract, all the other locks pass and the independent verdict is missing for
  the PR patch-id (no verdict, or only an author's). That is the moment the PR is ready
  to merge. A rejecting verdict does not trigger: the author fixes first.
- **Who.** Among the team agents that are not paused or archived, have the terminal
  (`comandos`) to write and write to the GitHub linked to the team, and are not among the PR authors
  (nor the one who asked to merge), broto picks the one with the fewest jobs in the queue, running or
  waiting; on a tie, the oldest on the team. Less queue is what returns the verdict sooner, and the
  rule is predictable for whoever looks at the panel.
- **How.** A board task for the chosen one ("Verify PR N of repository"), with the
  instructions (`preparar_copia` based on the PR branch, read the diff before the description, prove the
  behavior, `verificar_pr`, `remover_copia`, do not touch the code), and a job with task priority,
  not conversation priority (ADR 0093). The author is told the request was made and ends their turn. When
  the verdict arrives, broto enqueues a job for the author, in the conversation or task where they
  asked, saying whether it approved or rejected.
- **No loop.** The request stays in the table `pr_pedidos_verificacao` (migration 72), unique per team,
  repository and patch-id: the same content never generates two requests, even after a restart. A PR
  receives at most 3 requests (one per content); after that, it stops. If the chosen verifier finishes without a
  verdict, broto does not ask another for the same content. The return to the author happens once per
  request (conditional state swap).
- **No candidate, no verdict or exhausted:** the person the author's work came from (and whoever
  manages the team settings) gets an inbox item, which leads to the operations panel, instead of
  the PR getting stuck silently. The item goes away when a verdict arrives.
- The agent can still ask a colleague on its own; the lock stays the same.

## Update: the role and the verdict in the panel (2026-12-20, #748)

- The operations panel gains "PRs and independent verification, 7 days": per PR (repository and number),
  who is the author and in what role, who verified (or who was chosen), the verdict with the reason and the
  state: waiting for verification, approved, rejected, expired (past the 6 hours) or no verifier
  (broto found no one to verify, the chosen one finished without a verdict or the PR went past 3 requests).
  Each project's loop shows the same list, only for its repository.
- The list comes from the database (verdicts, requests and authorship from the last 7 days), built in
  `montaPrsDoPainel` in the types, so the server and the demo show the same. The PR's most recent content
  applies: a request for a new patch-id returns the PR to "waiting". The verdict of someone
  among the authors does not count in the state, as it does not count for merging.

## Update: authorship by `git push` (2026-12-20, #748)

- Before running, `rodar_comando` looks for `git push` in the command (also `git -C <folder> push`). For
  each one, it reads in the folder the current branch, the upstream and the URL of the named remote (or `origin`). The destination
  branches are those of the refspecs (the side after `:`, without `+` and without `refs/heads/`); with no refspec, or with
  `HEAD`, the current branch and the upstream's count. Whoever pushes becomes author of those branches in the
  GitHub repository of that remote, with the role `empurrou`, even if the push fails, as with `gh pr create`.
- **Why it is safe.** Marking authorship only makes the lock stricter: one extra mistake makes a
  verdict stop counting, never makes one count. That is why reading the command is broad (it matches
  `git push` even inside a text), and what it does not understand is left out without opening anything.
- **What changes in the limits.** The verifier who pushes a commit to the PR branch becomes its author:
  the verdict they give on the new content stops counting as independent.
- **What still escapes.** A push by script, alias, variable, `sh -c` with the command built at
  runtime or outside broto leaves no trace; a remote pointed by a non-GitHub URL does not either. The real barrier
  is still the remote's branch protection (ADR 0092).
