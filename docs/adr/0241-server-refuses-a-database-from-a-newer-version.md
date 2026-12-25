# 0241. The server refuses a database from a newer version

- Status: accepted
- Date: 2026-12-25
- Related: 0028, 0238

## Context

Migrations only move forward. Someone who goes back a version by hand, in the desktop app or in a
container, opens a database that the older code does not understand, and an agent can end up with more
access than it had.

## Decision

1. When the database version is higher than the number of migrations the server knows, the server does
   not open it. It changes nothing, says how to get back and exits with code 78.
2. The desktop app does not restart the server on that code and shows the reason.
3. When the desktop rollback cannot restore the copy, the data stays as it was, the app is not swapped
   and the person sees the reason. The copy is staged before any current file is moved.

## Consequences

- Going back a version needs the copy made before the update.
- Versions already released do not have this check.
