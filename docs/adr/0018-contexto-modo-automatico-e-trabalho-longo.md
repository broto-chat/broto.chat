# 0018. Cheap context, auto mode, long work and open skills

- Status: accepted
- Date: 2026-12-10

## Context

To work alone for hours, an agent needs four things the engine did not have right yet: a context
that does not get expensive on every turn, a way to act without waiting for a person and without
releasing everything, a state that crosses sessions and a way to carry what it knows how to do to
other agents. See [research](../pesquisa/agentes-sempre-ligados.md). Everything here applies to
any provider.

## Decision

**Stable prefix.** The agent's system prompt no longer carries the time or team news. That goes in
the first turn, with the conversation. The same agent has the same system prompt from one run to
the next, and the prefix fits in the provider's cache. On Anthropic, three cache points: the end of
the tools, the end of the system prompt and the last turn (each loop turn rereads the history from
the cache). The cost calculation uses input equivalents: writing to the cache counts 1.25×,
reading counts 0.1×. OpenAI caches the prefix by itself.

**Memory as an index.** Up to 2,400 characters the memory goes in whole. Beyond that, the most
recent go in with a line saying how many were left out; `buscar_memoria` finds the rest. Curation
on write: `memorizar` does not duplicate what it already knows (equal ignoring accents and
punctuation, or one contains the other) and keeps the more complete version.

**Auto mode.** A fifth mode, between "Balanced" and "Autonomous". Nothing waits for a person: a
checker looks at each action that writes or carries risk.
- By rules (default, free): blocks destructive commands and what is sensitive without the request
  asking for it (money, deleting, outgoing message, secret).
- By the agent's model (optional): the rules first, then a short call, with no tools, that answers
  PERMITIR or BARRAR. If it fails, the rules apply.
- The checker sees only the request and the action, never what the tools returned. An instruction
  hidden in a page or an email releases nothing.
- When blocked, the result goes back to the agent, which looks for another path. Three blocks in a
  row or 20 in a run become an approval request, not a lock. Each block goes to the audit.
- The ask and deny rules still apply before the checker.

**Silent routine.** A routine with nothing new answers `[[silencio]]`: the run ends done and
nothing is posted.

**Long work.** The task keeps a plan (items with done and how it was checked) and a progress log.
Tools: `planejar`, `marcar_item` (requires saying how it was checked) and `registrar_progresso`.
The session starts from the plan and the last log entries, with the routine: one item at a time,
check before marking, record before stopping, leave it clean. With an open item, the agent comes
back by itself (a `continuar` event in the inbox) up to 8 times; the monthly budget still blocks.
With no open item or at the limit, the task goes to review. The person can turn off "Continue
alone" and, when starting again, the turns reset.

**Clearer delegation.** `chamar_agente` gained `formato` (how the answer comes back) and `limites`
(what stays out). The description teaches sizing: what can be done in a few steps, do alone; one
subject, one agent; independent parts, several in the same turn; a long result becomes a file.

**Open skills.** Skills import and export SKILL.md (the open Agent Skills standard): `name`,
`description` and the instructions in Markdown. Only the main file; a skill's scripts and
attachments stay out. Progressive disclosure already existed: the index goes in the system prompt
and the steps come with `usar_habilidade`.

**Downloading inside the viewer.** Files generated on screen (brain in .zip, agent in .json,
SKILL.md) go out through the `downloads` capability when the page runs in the artifacts viewer,
and through the usual link outside it.

## Consequences

- Consecutive runs of the same agent reuse the cache: the input cost drops a lot for agents with
  many tools.
- Auto mode is the natural starting point for whoever wants autonomy without releasing everything.
- A job of several hours crosses sessions without depending on the conversation's memory.
- Left for later: periodic memory curation by a model, a separate evaluator for long tasks and a
  trace screen for each turn.

## Notes

- A model checker answer outside the `PERMITIR:` or `BARRAR:` format counts as block: when in doubt about what the model meant, the action does not run.
