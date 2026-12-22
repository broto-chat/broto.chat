# 0084. The agent's own background work

- Status: accepted
- Date: 2026-12-15

## Context

A run holds the agent: while it runs, whatever arrives for the agent waits for the next one. On a
long request (investigating logs, building a project, reviewing a whole repository) the person gets
no answer for anything else until the end, and the 12-turn limit cuts the work in the middle.
Delegating to another agent does not fit when the work is the agent's own.

## Decision

1. **`trabalhar_em_segundo_plano({ titulo, pedido })`** (`tarefas` group, write, low risk) creates a
   run of the same agent, in the same conversation and thread, marked `segundo_plano` (new column in
   `execucoes`). It sees the conversation like any run, goes to the end without asking for
   confirmation at each step, and answers with the report, which appears in the conversation as its
   reply.
2. **It does not occupy the agent.** `agentesOcupados` ignores background runs: a message that
   arrives in the middle becomes a new run, and the agent answers while the work goes on.
3. **It goes further**: up to 40 turns (or 3 times the configured limit), instead of 12.
4. **Limits**: up to 3 jobs running per agent; a background job does not open another.
5. **`ver_trabalhos`** lists the recent ones with their state and **`parar_trabalho`** stops one by
   id.
6. The prompt tells whoever has `tarefas` for writing: work of more than a few steps goes to the
   background, with one line about what will be done, and the turn ends there.

## Consequences

- The conversation keeps answering; the report arrives on its own, with no routine or checking in a
  loop.
- Two runs of the same agent can use the same machine at the same time (screen, browser, folder);
  it is the same agent, and the tools already treat the screen as having one owner at a time.
- More turns cost more; the cap of 3 jobs and the autonomy brakes still apply.
- No steering the work midway for now: to change course, stop it and start another.
