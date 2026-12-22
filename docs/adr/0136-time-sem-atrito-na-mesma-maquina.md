# 0136. A team without friction on the same machine: slots for heavy work, waiting instead of failing and a single incident

Date: 2026-12-16 · Status: accepted

## Context

The team that maintains broto.chat itself worked a whole day on the local broto.chat (2026-12-16): 14 agents on Claude Code, one AI account and a single machine, the Mac of whoever hosts ("This server"). In two and a half hours, 372 runs and none of the 50 tasks finished.

- Up to 51 commands per minute on the same machine: ten agents cloning, installing, building the app and running the 1,800-test suite at the same time. The disk filled up and the machine went down 44 times. All long work died midway and started over.
- At 09:21, the 14 imported tasks started in the same second, each with a background job.
- At 11:22, the account limit ran out for all 14. Each scheduled return kept firing and failing: 39 identical error messages.
- With the machine down, each agent scheduled a return, came back, failed and wrote "still stuck". Seven agents asked the person for the same thing, each in their own way.
- `git stash` is one for all copies of the repository: the work of two agents got swapped.
- Four agents picked ADR 0123 at the same time, and four investigated the same test failures that only happened on the Mac (the path with a space became `%20`).
- `bun install | tail` ended with `tail`'s exit code: the agent read "code 0" from an install that never ran.

## Decision

- **Slots for heavy work.** Installing, building, testing and cloning (`ehPesado`) take one of two slots per machine (`FreioDeCarga`). The command waits for a slot up to 5 minutes and, if none opens, returns without running, saying who is using the machine. A heavy background process holds the slot until it ends: the process watchdog, `processo_parar` or 45 minutes release it.
- **Disk checked first.** A heavy command starts with a `df` and stops with code 75, plus a hint on how to free space, when less than 3 GB is left.
- **Pipefail.** Commands run with `set -o pipefail` on Linux and Mac (on the server, on the machine and in processes). On Windows the command goes as it came.
- **Team tooling installed once.** `compartilhada/.ferramentas/bin` goes on the PATH on the server and on the machine, and the prompt says to look there before installing bun or gh again.
- **Wait instead of failing** (`adiaSePreciso`, before any AI call):
  - AI account at the limit with a return time: the run goes back to the queue for that time; whoever asked reads a single notice, and a return or a colleague waits quietly;
  - automatic work (return, task with no person, background) with the machine down: waits quietly and checks again every 2 minutes; the person asking is still answered;
  - at most 2 background jobs per workspace at the same time; the others come in gradually.
- **A single incident.** The prompt says that a machine being down, GitHub refusing or an account at its limit is a single incident: no return to check, no "still stuck", and only the main agent talks to the person. The others warn it once, with the exact error.
- **A task that arrived on its own** checks the PM's most recent triage before starting.
- **`git stash` blocked** in `rodar_comando` and `processo_iniciar` for stashing and popping from the shared drawer. Listing, showing and applying by SHA still work. Instead, a provisional commit on the agent's own branch.
- **ADR number reserved.** `reservar_adr` reads docs/adr on main and in open PRs, plus colleagues' reservations (event `adr.reservado`, 7 days), and returns the next free one. A test blocks a repeated number in docs/adr and an ADR missing from the README table.
- **Known failures in one place.** Before investigating a test failure, the agent reads `compartilhada/falhas-conhecidas.md` and notes there what to confirm on main.
- **Path with a space.** `URL.pathname` gives way to `fileURLToPath`, and the contract rule `caminho-de-url-decodificado` blocks going back.

## Consequences

- On a full machine, the agent waits its turn instead of taking the machine down. With more than 2 heavy jobs at a time, the team gets slower on a single machine; the right answer for a large team is one machine per group of agents, or a VPS.
- A slot held by a process that vanished without notice is only released after 45 minutes.
- Waiting for the account or the machine does not spend an AI call. A run waiting for the machine checks again every 2 minutes, with no deadline.
- This ADR fixes the number of the previous ADR, which came out as 0131 together with the icons one and became 0135.

## Update: the 5-minute wait in the code (2026-12-21)

The wait for a slot is still 5 minutes. The two callers that ask for a slot, `rodaNoAgente` (`ferramentas/comum.ts`, used by `rodar_comando`) and `processo_iniciar` (`ferramentas/processos.ts`), pass `maxMs: 5 * 60_000`, and the message returned says "the slot did not open in 5 minutes". The 10 minutes that appear in `FreioDeCarga.espera` are only the value when nobody states the limit, and today every caller states it.
