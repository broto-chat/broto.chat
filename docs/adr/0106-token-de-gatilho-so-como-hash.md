# 0106. Routine trigger token only as a hash

## Context

A routine's webhook address (`/api/gatilho/:token`) is a secret: whoever has it triggers the agent. The token was kept as plain text in `rotinas.token`, lookup was by equality and the screen always showed it. Anyone who read the database, a copy or an API response gained the power to trigger the routine.

## Decision

- The database keeps only the token's SHA-256 (`rotinas.token_hash`, unique index). The token has 192 random bits, so a fast hash is enough.
- The token appears once: in the response that creates the routine and in the one that generates a new URL (`POST /rotinas/:id/nova-url`). List, edit and realtime notices never carry it.
- Generating a new URL swaps the hash and invalidates the previous one immediately.
- Transition: when the database opens, every token still in plain text becomes a hash and the old column is zeroed. URLs already configured keep working, with no forced rotation. For old routines the URL can no longer be shown; whoever needs it generates a new one.
- A webhook routine created by a team import has no way to show the URL: the person generates a new one.
- `/api/gatilho/:token` and the per-IP limit do not change.

## Consequences

- A leak of the database or of a copy does not hand over webhook URLs.
- Whoever lost the URL has to generate another and update the system that calls it.
