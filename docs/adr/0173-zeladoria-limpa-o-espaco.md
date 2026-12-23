# 0173. Housekeeping cleans up space, looks after the brain and shows everything on one screen

- Status: accepted
- Date: 2026-12-17
- Related: 0148 (disk lock), 0013 (team brain), 0169 (housekeeping)

## Context

The first version of housekeeping (ADR 0169) looked after stalled tasks and forgotten work copies.
Space kept growing by other paths: copies of already complete tasks with a stray file, local branches
that are already on the remote, clones in `compartilhada/repos` that nobody uses anymore and folders
of archived agents. The disk lock (ADR 0148) stops the agents when the disk fills up, but does not say
what takes the space and frees nothing. The brain has a health view that only helps whoever remembers
to open it. And what housekeeping did showed up nowhere.

## Decision

**It cleans by itself, on every pass, everything that loses nothing:**

- **Copy of a complete task** (done or archived) with an uncommitted change or an unpushed commit: the
  loose work becomes a commit on the local branch (`wip: guardado pela zeladoria`, in the shared
  clone) and the folder goes away. No question: nothing is lost. A copy with no task and with loose
  work still goes to the agent and then to the person, as in ADR 0169.
- **Once a day on each disk** (the server or each machine), in each clone of `compartilhada/repos`:
  - records of copies that no longer exist go away (`worktree prune`);
  - a local branch that is already in the remote's main branch, and that is not open in any copy, is
    deleted;
  - a clone with no open copy, nothing outside the remote, no change and no use for 30 days
    (`FETCH_HEAD`, `HEAD` and `index` unchanged) is deleted: it can be cloned again, and
    `preparar_copia` does that by itself;
  - the rest goes through `git gc --auto`.

  The clone's use is read before any git command, and the script uses
  `git --no-optional-locks status`, which does not rewrite the `index`. This way housekeeping itself
  does not renew a clone's use date, and does not fight for a lock with an agent working in it.
- **In the database**: a finding resolved more than 90 days ago and a measurement of an agent that no
  longer exists go away.

**It measures the space** of each agent folder, archived ones included, at most every 6 hours: work
copies, the whole folder, the shared folder and free disk (table `zeladoria_pastas`). The script only
measures.

**It warns without waking the model.** Zeca sends a direct message, written by code, to whoever looks
after it:

- **Tight disk** (less than 5 GB or 10% free) on the server or on a machine: what takes the most,
  agent by agent, and the shared folder. At most once a day, while it lasts. It is a warning before
  the lock, not in place of it.
- **Brain** with expired notes, broken links or empty notes, through the same health as ADR 0013: at
  most once a week, while it lasts.

**It asks about what does not come back.** The folder of an agent archived for 30 days, taking 1 MB
or more, becomes a question from Zeca to whoever looked after the agent: continue keeps the folder for
90 days, discontinue deletes its files (without touching the shared folder), and then it asks again in
2 weeks. Deleting only happens with the person's tap.

**One screen: Work > Organization** (`trabalho-organizacao` in the map). It shows what awaits a
decision, what is with the agents and until when, what was left for later, the space of each folder
and what housekeeping did (through the `zeladoria.*` audit). The on and off button lives there and
requires the permission to change settings. Turning it back on unarchives the caretaker, if it was
archived.

## Consequences

- Space that nothing uses comes back by itself, every day, without anyone asking and without losing
  work.
- Whoever looks after the team knows what takes the disk before the lock stops the agents.
- Each machine runs a measuring script every 6 hours per agent and a tidying one per day. `du` on a
  large folder takes a few seconds.
- The tidying script only looks at `compartilhada/repos`. The rest of the shared folder (data, tools)
  belongs to the agents and stays as it is.
- Left for later: the weekly summary and model judgment of a task replaced by another.
