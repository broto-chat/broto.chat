# 0169. Housekeeping: the team tidies itself and asks only what is someone's decision

- Status: accepted
- Date: 2026-12-17
- Related: 0017 (agent inbox), 0022 (right-hand agent), 0093 (one copy per job), 0121 (asks you)

## Context

With many agents working, the mess grows without anyone asking for it. Each job that changes code
creates a copy in `trabalhos/` (ADR 0093), and it only goes away if the agent remembers to run
`remover_copia`. A task stays in "doing" after the job failed, was stopped or ended without closing,
and nobody notices. A task in review waits for days. Today someone has to notice and ask the
right-hand agent to tidy up: human upkeep for something the system already knows how to see.

Tidying alone has a limit: deleting unsaved work or closing a task is the owner's decision, not a
sweep's.

## Decision

**A sweep in code, with no model.** `Zeladoria` (`packages/motor/src/zeladoriaMotor.ts`) goes through
each workspace every 30 minutes, on the server's clock. It is cheap and does not depend on the model
to happen. The rules are pure functions in `packages/motor/src/zeladoria.ts`, with the deadlines in
constants.

**What it looks at in this first version:**

- **Tasks.** Stalled: in "doing", with no job queued, running or waiting, for 6 hours, with the reason
  (the last job failed, was stopped, ended without closing or never ran) and the plan's open items.
  Forgotten: in review for 3 days, or assigned and not started for 14.
- **Work copies** of agents with a terminal. A read-only shell script lists each folder in
  `trabalhos/` with uncommitted files, commits that no remote branch has and the time of the last
  commit, and cleans the worktree records of folders that no longer exist. The copy is tied to the job
  by the start of the run id, which `preparar_copia` puts in the name. A machine that is off, or on
  Windows, is left for the next pass.

**Three levels of action:**

1. **It does by itself what loses nothing.** A copy with no changes and everything on the remote, from
   a job that ended a day ago (or with no known job and no commit for 7 days), and whose task is not
   open, goes away with `git worktree remove` without `--force`: if something changed in the meantime,
   git refuses. A copy of a still-open task stays, because the next session may come back to it.
2. **It sends a note to the owner agent**, once, with a one-day deadline: finish the task or say in a
   comment why it no longer makes sense; save the copy with commit and push, or remove it. It goes to
   the agent's inbox (ADR 0017), linked to the task.
3. **It asks a person** after the deadline, or directly when it is a forgotten task: continue,
   discontinue or leave it for 2 weeks. The person is whoever created the task, or whoever looks after
   the agent.

**The caretaker.** The one who asks is an agent with a human name, "Zeca", role "Housekeeping",
created on the first pass with the right-hand agent's brain and looked after by the same person. It
does not read, browse or remember: it only talks and applies the decision. It asks with `perguntar` in
the direct conversation with the person, so the card shows up in "Asks you" (ADR 0121), on the phone
and in the notch like any question. Archiving the caretaker turns housekeeping off and it does not
recreate it (`ajustes.zeladoria = { ligada: false }`).

**The decision is applied in code, never by the model's text.** `decidir_zeladoria` is in the
`zeladoria` access group, which does not show on screen and which only the caretaker receives at
birth. Even so, it checks that the caller is the workspace's caretaker. The tool does not receive the
decision: in the same run, it looks for the answered `perguntar` card with the exact text stored in
the finding and the three fixed options, and reads what the person tapped. A question with other text,
swapped options or an answer outside the list change nothing. This also separates two findings that
the inbox merged into a single run.

- **Continue**: the owner agent receives the request to resume, and housekeeping waits 3 days before
  looking again.
- **Discontinue**: the task leaves the board with a comment saying who decided. On the next pass, its
  copies become a commit on the local branch (`wip: guardado pela zeladoria`, in the shared clone) and
  the folder goes away. Nothing is lost; only the folder disappears.
- **Later**: the finding stays quiet for 2 weeks and is looked at again.

**One finding per case, with a state** (table `zeladoria`, in `packages/db/src/zeladoria.ts`): open,
nudged, asked, postponed or resolved, with the target's key, the reason, the question and until when
it stays quiet. This is what prevents insisting twice and asking again about what was already
postponed. A case that resolves itself (the task started moving again, the agent removed the copy) is
marked resolved on the next pass. Each cleanup and each decision goes into the audit
(`zeladoria.limpeza`, `zeladoria.decisao`, `zeladoria.zelador`).

**Maintenance commands with a minimal environment.** Without a machine, the script runs in the agent's
folder with the system PATH, HOME in the folder and nothing else: no server key reaches it.

## Consequences

- A forgotten copy and a stalled task stop depending on someone noticing. What is safe disappears on
  its own, and the rest arrives as a note to the agent or a one-tap question to the right person.
- Every workspace with a right-hand agent gets Zeca on the first pass. Whoever does not want it
  archives the agent.
- The model only runs when there is a question to ask, so the sweep costs one shell script per agent
  with a terminal every half hour.
- Left for the next PRs: storage (size of `trabalhos/`, `compartilhada/`, attachments and free disk),
  brain health and the agents' files; the "Work > Organization" screen with what housekeeping found,
  did and awaits, and the off switch in Settings; the weekly summary; and model judgment of a task
  replaced by another.
