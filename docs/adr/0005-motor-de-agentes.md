# 0005. Agent engine: runs, tools, approvals and routines

- Status: accepted
- Date: 2026-12-09

## Context

The product is an agent manager (references: team chat, Local Manager, Construct). We need an
engine that runs on the user's machine, switches models without rewriting anything, asks for
permission before dangerous actions and works on its own at scheduled times.

## Decision

- **Its own package `packages/motor`**, with no HTTP or React: it receives the `Banco` and
  publishes notices.
- **Provider-neutral history** (`usuario`, `assistente`, `ferramenta`), translated by each
  adapter: `anthropic`, `openai` (works for any compatible API, including **Ollama** at
  `/v1`), `claude-code` (the local CLI) and `demo` (deterministic, no network, for first use and
  for tests).
- **Tools in groups** (files, commands, web, tasks, conversations), each group with a level
  `nenhum`, `ler` or `escrever` per agent. Files only inside the agent's folder.
- **Approval by risk:** each tool declares its risk; the workspace rule (`arriscado`,
  `escrita`, `nada`) decides whether to stop. The run stays `aguardando`, with the history saved,
  and resumes from where it stopped after the decision. "Always approve" saves the tool on the agent.
- **Queue:** one run per agent at a time, up to 4 agents in parallel; runs stuck in a crash go
  back to the queue on startup.
- **Routines:** 5-field cron in the workspace time zone, plus one-time callbacks
  (`agendar_retorno`). The scheduler checks every `AGENDADOR_MS`.
- **Deliverables** are files that the agent marks with `entregar`; they show up as a card in the
  conversation and in the deliverables list.

## Consequences

Switching models is changing one field on the agent. Demo mode makes the whole product
browsable with no key at all. `docker-compose.yml` now starts only the app with a data volume;
the Postgres adapter from ADR 0004 remains future work.

## Limits of `rodar_comando` (#226)

Every command runs in its own process group, with time and output limits (a ceiling on the machine and
in the config). When a limit is exceeded or on cancel, the whole group gets SIGKILL. Known limits:

- If the server dies in the middle of a command, the process group is orphaned and keeps running until
  it finishes. There is no cleanup on the next startup.
- On Windows only the parent process is killed; children may survive.
- When output is cut off (256 KB), a secret split at the limit can escape the mask and leak only a
  prefix. Low risk, accepted.
