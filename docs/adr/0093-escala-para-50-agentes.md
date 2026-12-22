# 0093. Scaling to 50 agents: capacity, priority queue, one copy per job and a panel

- Status: accepted
- Date: 2026-12-15
- Related: 0017 (agent inbox), 0084 (background), 0087 to 0092 (contract)

## Context

The engine ran at most 4 jobs at the same time per server, in the order they arrived. With 50 agents,
46 waited, and a nightly routine could jump ahead of someone waiting for an answer in a conversation.
Several agents on the same repository also stepped on each other when they shared the clone, and
there was no place to see the whole team working.

## Decision

1. **Capacity per server**: `EXECUCOES_SIMULTANEAS` in the config. Without a value, it comes from the
   machine's memory: 2 jobs per GB, from 4 to 50. For 50 agents at the same time, about 25 GB of
   memory or the explicit value.
2. **Priority queue**: a request in a conversation goes first; then a board task; then routine,
   trigger and background job. Within each group, the oldest first. One job per agent at a time still
   holds.
3. **One copy per job** (`preparar_copia`): a shared clone in `compartilhada/repos` (made once, then
   only updated) and, for each job, a `git worktree` on a new branch in `trabalhos/`. `remover_copia`
   refuses to delete a copy with uncommitted changes or a commit without a push, unless the agent
   forces it. The prompt for agents that run commands tells them to use it.
4. **Operations panel** (Work → Operations, `/trabalho/operacao` on the map):
   - capacity in use, queue and who is waiting;
   - what finished and failed in 24 hours, with the average time;
   - each agent with its current job and how many are waiting;
   - the queue in the order it will run;
   - the projects' contracts over 30 days: how many verifications passed and what fails most.

   A conversation job the person does not take part in shows up without the title.

## Consequences

- More jobs together ask more of the AI accounts: the limits and the account rotation (ADR 0028)
  matter more.
- The shared clone holds everyone's worktrees: deleting its folder breaks the open copies.
