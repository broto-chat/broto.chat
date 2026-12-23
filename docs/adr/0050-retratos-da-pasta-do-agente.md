# 0050. Agent folder snapshots with a shadow git

- Status: proposed
- Date: 2026-12-13
- Task: #713. First part: the machine module. The link to the run, the "restore files" order and the screen API come later.

## Context

The product's "almost everything can be undone" covers only management. What the agent does to the files of its own folder
(`apps/maquina`, `pasta()`) has no undo: an `rm`, a script that overwrites or an install
stay as they are. Changes made by shell commands are exactly the ones file tools
do not see.

## Decision

1. **A snapshot before the first action that writes**, with a shadow git: the repository stays outside the
   folder (`<root>/retratos/<agent>.git`, permission 0700), so the agent's tools do not
   reach it and shell commands also enter the snapshot. No new dependency (uses the machine's `git`).
2. **Each snapshot is a parentless commit** in `refs/retratos/<id>`. Keeping only the last 20 per agent
   (default) means deleting the ref and running `gc`.
3. **Outside the snapshot:** `.navegador`, `node_modules`, files above 20 MB (default). A folder above
   500 MB (default): the run continues without a restore point and the reason goes to the log.
4. **Restoring** first takes a snapshot of the current state (you can undo the restore) and restores only what
   changed. It refuses: a run in progress in the folder, an id that does not exist, a path with `..`, a parent that is a symlink
   and a symlink or submodule inside the snapshot. What is in place (link, hardlink,
   folder) is removed before writing: writing over it would follow the link or touch the same inode of a
   file outside the folder.
5. **Deleting snapshots** of the agent removes the whole repository (what had a secret goes too).
6. The content of the snapshots never goes to a log.

## What stays out

- The link to the run (storing the snapshot id), the machine order, the screen API and the per-agent
  turn-off button.
- Snapshot of a folder over 500 MB: no restore point, on purpose.

## Cost

Measured on a 100 MB folder with 5 thousand files: the first snapshot takes a few seconds, the
following ones about 150 ms (git only rereads what changed). If the first one noticeably delays the first action, take the first snapshot
in the background when the agent is created.

## Known limits

- A `.gitattributes` inside the folder can alter the restored content (integrity, not escape).
- Two snapshots at the same time on the same agent share the index; a per-agent lock is missing.
- The agent name is cleaned to form the repository name, so names like `a.b` and `ab` may collide.
