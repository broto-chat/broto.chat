# 0022. The right hand: the main agent runs the team, with history and undo

- Status: accepted
- Date: 2026-12-10

## Context

The main agent answered on Home and summarized what the others did, but changed nothing. The
person wants it to be a global AI for the workspace, one that:
- changes settings;
- creates and edits agents;
- schedules routines for the others;
- makes proposals and tells the others to work.

All with audit and change history.

## Decision

**Management tools** in a new access group, "Team management".
- To view: `ver_time`, `ver_agente` and `historico_de_mudancas`.
- To act: `criar_agente`, `alterar_agente`, `alterar_ajustes`, `agendar_rotina_para`, `mandar_fazer` and `propor_mudancas`.

The main agent has this access without anyone ticking anything (`acessoEfetivo`); the others only
if someone grants it. Granting management to another agent requires the permission to change settings.

**Never more than the person.** The agent acts on behalf of whoever asked (in a routine, whoever
looks after it) and each change requires the permission the screen would require of that person:
- `agentes.criar` to create an agent;
- `agentes.editar` (or being the agent's caretaker) to change an agent;
- `autonomia.gerenciar` to touch autonomy;
- `workspace.ajustes` to change settings;
- `rotinas.criar` to create routines.

Data coming from the model is cleaned field by field: only known fields, with the right type and
size, and agent and sector names checked.

**Autonomy.** The tools that change things fall into a new category, "Team management" (sensitive).
- In the default of a new workspace, it asks for approval.
- In automatic mode, the verifier blocks when the request does not mention an agent, setting or routine.
- Viewing the team and proposing never ask for approval, because proposing changes nothing.

**One history only** (`mudancas`). Each change stores:
- what changed (target and action) and only the fields that changed, with before and after;
- who did it and on whose behalf;
- which run or proposal it came from, and the reason.

It covers changes by the right hand, applied proposals and those made by people on the screen
(agents and settings). SSO is left out, because it has secrets and its own screen.

**Undo** brings back the previous value, and the undo also enters the history:
- a created agent goes to the archive;
- a created routine is deleted.

If the same field changed again afterwards, the newer change must be undone first. Undo requires
the same permission as doing. It can be done from the change card in the conversation or in
Settings › Change history.

**Proposals.** Several changes with a reason, for a person to apply or refuse at once.
- They appear in the conversation and in "Needs you".
- Applying checks everything against the permissions of whoever clicks and applies in one
  transaction: either everything goes in, or nothing.
- Two clicks do not apply twice.

**Tell to do** creates a task already started in the other agent's inbox. The result shows up in
its direct conversation with whoever asked.

## Consequences

- "Create a support agent", "put Max on automatic" and "lower Rui's cost" become an action or a
  proposal, with a full trail.
- Every configuration has a past that can be queried and reverted, whether it comes from a person
  or an agent.
- The audit keeps recording each step (`gestao.*`).
- Machines, vault, connections, people and roles were left out of this first version. They came
  later, with their own rules, in [ADR 0023](0023-gestao-de-pessoas-acessos-e-recursos.md).
