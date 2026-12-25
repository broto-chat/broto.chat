# Known server limits

Measured by `apps/server/src/scale.test.ts` (SQLite database on a temporary disk, no network, one development machine).

## Load

| Scenario | Result |
| --- | --- |
| 20 simultaneous sign-ups (20 workspaces) | about 1.2 s in total, all created, distinct ids |
| 100 simultaneous reads of `/agentes` (20 people, 5 rounds) | about 10 ms, all 200 |

The numbers vary with the machine; the test only fails if something goes wrong, not if it gets slow.

## Size of the machine

Measured with `bun scripts/measure-screens.ts <agents>` inside a Linux container (arm64, 6 CPUs, 22 GB). Each agent has its own screen (window manager, desktop and browser) and public web pages open. Memory is the container's memory without reclaimable file cache, and includes the process that drives the screens.

| Agents with screen | Memory idle | Memory working (average / peak) | CPU cores (idle / working) |
| --- | --- | --- | --- |
| 1 | 317 MB | 375 / 403 MB | 0.14 / 0.14 |
| 3 | 897 MB | 921 / 943 MB | 0.17 / 0.43 |
| 10 | 3.4 GB | 3.5 / 3.5 GB (idle peak 3.6 GB) | 0.65 / 1.02 |

The server by itself, on an empty database, used about 50 MB (84 MB resident), also after 2,000 health checks.

What the installer recommends leaves room on top of that for the operating system and for the commands the agents run (builds and tests can easily use more than the screen itself). That margin is a judgement, not a measurement.

| Use | Recommended |
| --- | --- |
| Without the agents' screen | 1 GB, 1 vCPU |
| 1 agent with screen | 2 GB, 2 vCPU |
| 3 agents with screen | 4 GB, 2 vCPU |
| 10 agents with screen | 8 GB, 4 vCPU |

Caveats: the development machine was heavily loaded during the run, so read the CPU figures as a floor. With 10 agents some pages were still loading or failed with a network error at the end of the run. No AI model ran: agents that call a local model need far more.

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
