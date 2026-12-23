# Always-on agents: the premises and where broto.chat stands

Reading of Anthropic articles about agents that work on their own, compared with what
broto.chat does. The articles talk about Claude, but the ideas apply to any provider: broto
applies everything in the engine, the same for Anthropic, OpenAI, Ollama and Claude Code.

Sources:

- [Building always-on agents](https://claude.com/resources/articles/building-always-on-agents)
- [Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents)
- [How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system)
- [Agent harness design: 3 patterns](https://claude.com/resources/articles/harnessing-claudes-intelligence)
- [Equipping agents for the real world with Agent Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills)
- [Claude Code auto mode](https://www.anthropic.com/engineering/claude-code-auto-mode)

## The cycle

An always-on agent repeats a cycle: an event arrives, a session opens, the tool loop runs, the state
is saved and, if needed, something goes out. What changes between a chat agent and an always-on one
is what surrounds the loop: where the work comes from, how time
passes, what it remembers, what it can do without asking and what goes out.

## Premises and status

| Premise | Before | Now | ADR |
|---|---|---|---|
| A durable inbox per agent, with deduplication by origin | Each message became a run on the spot; a repeated webhook ran again | `eventos_entrada` with a unique key per workspace; the webhook uses the delivery id (Idempotency-Key, X-GitHub-Delivery, webhook-id) | 0017 |
| One active worker per inbox; what arrives midway goes to the next round | Two messages in a row opened two queued runs | A busy agent makes the inbox wait; what arrives midway enters the next run | 0017 |
| Batched events | There were none | Messages wait 800 ms and become a single request ("3 messages arrived…") | 0017 |
| Whoever receives the event only acknowledges and leaves | The route created the run | The route records the event and replies; the engine consumes it | 0017 |
| Separate timers that only put events in the inbox | The clock created the run directly | The clock puts an event with key `timer:<routine>:<time>`; advancing the schedule is a conditional swap | 0017 |
| Several servers without running twice | A single server: on restart, everything that was running went back to the queue | A lease per run, renewed every 20 s; whoever dies loses the lease and another resumes | 0017 |
| Always-loaded instructions and an index of what is known, with on-demand reading | Up to 50 whole memories in the system | Small memory goes whole; large becomes the most recent ones and `buscar_memoria` finds the rest; the brain was already an index | 0018 |
| Memory curation | There was none | On write: the same memory does not duplicate, the more complete version stays | 0018 |
| Stable prefix and prompt cache | Time and team news in the system: each run broke the cache | Stable system; time, news and conversation go in the first turn; Anthropic with three cache points | 0018 |
| Run without sending anything | Every routine posted | A routine with nothing new answers `[[silencio]]` and does not post | 0018 |
| A classifier that blocks the risky and lets the agent find another path | Only ask for ok or release everything | Automatic mode: a verifier by rules (free) or by the agent's model; blocked goes back to the agent; 3 in a row or 20 in a run become a request for ok | 0018 |
| The verifier does not see what the tools returned | none | It sees only the request and the action: an instruction hidden in a page releases nothing | 0018 |
| Long work in sessions: plan, progress diary, one item at a time, item done only after being checked | A task ended in one run and went to review | Plan and diary saved on the task; `marcar_item` requires saying how it was checked; with an open item the agent comes back by itself up to 8 times | 0018 |
| Delegate with a goal, response format, limits and proportional effort | Request and context | `formato` and `limites` fields; the tool explains when to delegate, to how many and that a long result becomes a file | 0018 |
| Skills by progressive disclosure, in the open format | Index in the system and steps on demand (already so) | Imports and exports SKILL.md | 0018 |
| Credentials out of the model's reach | Vault with typing by the machine, already existed | No change | 0010, 0011 |
| Deferred actions (ask without blocking) | A request for ok pauses the run and resumes later | No change | 0005, 0014 |

## What came after (ADR 0021)

- **Dreaming:** model-based memory curation runs once a day, only on what the agent
  learned on its own.
- **Separate evaluator:** checks a long task before it goes to a person and can
  send items back to redo.
- **Trace:** each run shows why it ran, what it did and what changed outside.
- **Output without repeating:** an effects log makes the resume not repeat what was already done.
  The outbound queue with automatic resend was left out on purpose: repeating a message without
  knowing whether it went out is worse than asking.
