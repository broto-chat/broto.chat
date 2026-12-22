# Known server limits

Measured by `apps/server/src/escala.test.ts` (SQLite database on a temporary disk, no network, one development machine).

## Load

| Scenario | Result |
| --- | --- |
| 20 simultaneous sign-ups (20 workspaces) | about 1.2 s in total, all created, distinct ids |
| 100 simultaneous reads of `/agentes` (20 people, 5 rounds) | about 10 ms, all 200 |

The numbers vary with the machine; the test only fails if something goes wrong, not if it gets slow.

## Isolation

20 people, each in their own workspace, try to read 13 routes and create an invitation in another's workspace: no response below 400. Without a cookie, no route opens.

## SSO and SCIM coverage

`sso.test.ts`, `ssoPendentes.test.ts` and `scim.conformidade.test.ts`.

## Limits

- One process, one SQLite file: writes are serialized. It serves a team well; there is no replica or multiple servers.
- The limit on sign-in attempts and two-factor codes lives in memory: a restart resets it, and it is not shared between processes.
- The limiter keeps at most 50 thousand keys; above that it discards the oldest.
- The autonomy brakes live in the process memory: each agent starts at most 30 jobs in 10 minutes, and alerts from the same origin within 1 minute become a summary instead of a job. Since alert titles come from the public webhook, at most 1000 origins are kept: expired windows go first, then the oldest.
- The body of a request to `/api` can be up to 10 MB; above that 413 comes back before it is read.
- Real-time events (SSE) live in the process memory; each open connection is a server connection.
- There is no load test with thousands of people or of messages in volume; the numbers above are only a floor.
