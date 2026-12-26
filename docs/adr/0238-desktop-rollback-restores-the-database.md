# 0238. The desktop rollback restores the database too

- Status: accepted
- Date: 2026-12-25
- Related: 0028

## Context

When a new desktop version fails to open three times, the app goes back to the previous one. The
database stayed as the new version had migrated it, and migrations only move forward, so the previous
version read data it does not understand.

## Decision

1. **The new version copies the database on its first boot**, after ending leftover processes and
   before its server starts, so no migration has run yet. Doing it in the new version also covers
   updates installed by versions that are already out.
2. **The rollback restores that copy before swapping the app.** The migrated database is kept in the
   backups folder.
3. **Without a copy there is no rollback.** If there is a database and it could not be copied, the app
   stays on the new version and records why.
4. The copy is removed when the new version opens, or when another version is running.

## Consequences

- What was written after the update is not in the restored database. It stays in the kept file.
- The update needs free space for one more copy of the database.
- A server updated by hand or by container is not covered: going back there is in `docs/migracoes.md`.
