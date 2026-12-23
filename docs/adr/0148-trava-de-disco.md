# 0148. Disk lock: Broto stops the agents before a full disk cuts a write

Date: 2026-12-17 · Status: accepted

## Context

In the second round of the broto.chat team on the host's Mac (2026-12-17), 4 agents testing and building the app took the disk from 5 GB to 2 GB free in 15 minutes. The server went down and came back three times in the middle of the work (4 interrupted runs), and the repository's own tests, running on the same disk, got "disk I/O error" in SQLite.

With a full disk, the worst part is not stopping: it is stopping in the middle. A message goes out cut, a run is saved halfway, an event is lost. Until now, Broto only showed "Disk space" in Problems and let everything go on until it failed.

## Decision

- **Three levels**, by free space in the data folder: below 5 GB, warning; below 2 GB, **lock**; the lock only lifts at 3 GB free, so it does not flip on and off at the edge. With no disk reading, nothing changes.
- **Locking is stopping on purpose, with room to spare**: the server checks the disk every 30 seconds. On locking, the engine:
  - puts what is running back in the queue (`devolveParaFila`), as in a worker crash, and the return resumes from the saved history. Nothing becomes a failure or "stopped";
  - does not start anything else: no run, no event becoming a run, no routine, deadline, watcher or curation;
  - stops the agent processes that write to the same disk (the local ones and those of the "This server" machine).
  Scheduled messages and the GitHub watcher also wait.
- **What writes is refused before the database**: with the lock, every request that changes data gets 507 with the reason (`codigo: disco_cheio`). Reading, deleting (which frees space), signing in and out go through.
- **The app warns in full**, like a phone out of space: a screen over everything says how much is left, that nothing was lost and how much is needed to come back. It opens with the live notice (`disco`) or with the first 507, and goes away by itself when the server unlocks (`/api/health` says `disco.travado`).
- **Trail**: `servidor.disco_travado` and `servidor.disco_destravado` in each workspace, with the free space.
- **Unlocking** brings everything back by itself: the engine picks up the queue and the inbox from where they stopped.

## Consequences

- With 2 GB free the database still writes the little the lock needs (put back in the queue, the trail), and nothing more.
- An agent process that is not on the server's disk (connected machine, Docker, VPS) keeps running; only what writes to the same disk stops.
- The levels are fixed. A server with a small disk locks earlier in proportion; if the case shows up, the levels become a setting.
- The screen locks the person too: nobody writes a message that would fail. Deleting remains possible, to free space from the app itself.
