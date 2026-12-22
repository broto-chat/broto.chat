# 0012. Team, custom roles and governance

- Status: accepted
- Date: 2026-12-10

## Context

Until now the team had three fixed roles (owner, admin, member) and a workspace spending cap. With
more people and more agents, we lacked a way to say who looks after each agent, which area it
works in, who it answers to, who can do what and how much each person spends. The `responsavelId`
already existed on the agent, but it decided nothing.

## Decision

**The Team page replaces the Agents one**, with five views over the same data: List (with bulk
changes and undo), Org chart (by person or by department, with drag and drop), Map (channels, who
looks after what and who asked whom for help in the last day), Departments, and Governance and
usage.

**A department** is an area with an owner, a deputy and a supervisor agent. Choosing the
supervisor makes the department's agents answer to it. **Answers to** is an agent field that only
organizes: it grants no permission. The server rejects cycles.

**The owner really is in charge.** An agent's approval requests go to whoever looks after it, to
the department's owner and deputy and to whoever has "approve actions of any agent". The inbox and
the emails follow the same rule. Whoever does not decide sees the request, without buttons.

**Fine-grained permissions instead of "admin only".** There are 21, in five groups. The base role
"Everyone" is editable and applies to every member. Owners and admins have all of them. Team roles
(Sales, Area lead…) add permissions, and nobody grants what they do not have. Each route that was
"admin only" now asks for the right permission, and the ones that were open (create agent,
channel, routine, edit wiki, review memory) now ask for one that "Everyone" already carries, so
the team can take it away.

**Channel exceptions** apply only there, to send messages, call agents and manage the channel. The
person's exception beats the role's (between roles, allow wins), which beats the one for
"everyone"; with no exception, the roles apply. Only the owner changes admins' exceptions. **Who
can talk** to an agent belongs to the agent: the whole team, only whoever looks after it, or
chosen roles and people.

**Usage per person.** Each run stores `pessoaId`: whoever asked, or, in a routine, whoever looks
after the agent; an agent called by another inherits it. The monthly limit comes from the person,
otherwise from the role (the most generous), otherwise from the default. On reaching it, new work
stops or only warns; at 80% the person sees it on Home and the audit records it.

The rules are pure functions in `@broto/tipos` (`permissoesDe`, `podeNoCanal`, `podeAprovar`,
`limiteDe`, `somaUsoPorPessoa`), used by the server, the demo and the screen.

## Consequences

- A member who created agents, channels and routines keeps creating them: "Everyone" already comes
  with that.
- Usage per agent and the audit now ask for "view spending" and "view the audit".
- Old runs have no `pessoaId`; they count for whoever looks after the agent.
- The limit looks at the current month by the server clock, like the workspace cap.
