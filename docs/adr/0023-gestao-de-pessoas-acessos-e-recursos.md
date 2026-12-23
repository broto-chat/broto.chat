# 0023. Management of people, access and resources by the right hand

- Status: accepted
- Date: 2026-12-10

## Context

[ADR 0022](0022-braco-direito.md) gave the main agent the management of agents, settings and
routines. Machines, vault, connections, people and roles were left out, because they hold secrets
or change who can do what. The person asked for them to be included too, with the same scheme of
proposal, history and undo.

## Decision

**Same path, more items.** The management item gained these types:
- people: `convidar_pessoa`, `alterar_pessoa` (role, job roles, sectors, what they see) and `remover_pessoa`;
- team roles: `criar_cargo`, `alterar_cargo` and `apagar_cargo`;
- sectors: `criar_setor`, `alterar_setor` and `apagar_setor`;
- vault: `alterar_cofre` and `apagar_cofre`;
- apps: `alterar_conexao` (name, turn on, turn off) and `apagar_conexao`;
- machines: `alterar_maquina` (name) and `apagar_maquina`;
- and an agent's machine (`maquina` in `alterar_agente`).

All go through `confereItem` and `aplicaItem` and become a history line with before and after.
They apply through the tool, through a proposal and through the screen. Items that point to
something carry the target's name (`alvo`), so the proposal reads on its own even if the target is renamed.

**Tools.**
- To view: `ver_acessos` shows people, roles and permissions, invites, vault (names only), apps and
  machines.
- To act, one tool per area: `gerir_pessoas`, `gerir_cargos`, `gerir_setores`,
  `gerir_cofre`, `gerir_apps` and `gerir_maquinas`. All are high risk, in the "team
  management" category, which asks for approval by default.

**Permissions.** Each item requires what the screen would require:
- inviting requires `pessoas.convidar`;
- changing or removing a person requires `pessoas.gerenciar`;
- roles require `cargos.gerenciar`;
- sectors require `equipe.organizar` (or leading the sector);
- the vault requires `cofre.gerenciar`;
- apps require `apps.conectar`;
- machines require `maquinas.gerenciar`.

Two more rules, which the screen also follows:
- **Nobody gives what they do not have.** A new role, a role with more permissions, or giving
  someone a role requires that whoever answers holds each permission. Undo follows the same rule.
- **The owner role does not go through management.** Nobody becomes or stops being an owner here.
  Only an owner changes someone's role (admin or member). An owner is not removed from the team by
  the agent, and nobody removes themselves through it.

**Secrets never pass through the agent.** The agent neither reads nor changes:
- the value, login and site of a vault item;
- an app's token and address;
- a machine's key.

In the vault it changes only name, description, who can use it and expiry. Changing an app's
address could send the token to another server, so it stays on the screen only.

**Undo.**
- Changes go back to the previous value.
- An invite not yet accepted is canceled.
- Whoever left the team comes back with the same role, job roles, sectors and visibility.
- A deleted role or sector comes back (with another id) for those who had it and for the agents that were in it.
- A deleted vault item, app and machine **do not come back**: the secret and the link went with them.

**What cannot be undone goes only by proposal.** The agent does not delete a vault item, an app
or a machine on its own, even with full autonomy. The tool hands the request back to
`propor_mudancas`, and only a person applies it, with the button. A cloud machine (VPS) is only
deleted through the screen, because deleting the VPS at the provider is another step, which may fail.

**Effects outside the database.** Sending the invite email, closing and testing an app and
turning off a machine are hooks (`GanchosGestao`) that the server fills in. In a proposal, they
run only after the transaction has saved everything, so there is no invite email from a proposal that rolled back.

**The screen also enters the history.** Invites, role, job roles and sectors of people, roles,
sectors, vault (without the value), apps and machines changed through the screen become history
lines, with the same undo. Whoever cannot see the audit only sees in the history:
- the agents they already see;
- the routines;
- what changed on themselves.

**Item details** (`packages/tipos/src/gestao.ts`).
- Channels came later, with `criar_canal`, `alterar_canal` and `apagar_canal`. Who joins and who
  leaves come as participants (`entram`, `saem`); when created with no people, everyone joins.
  Deleting a channel takes its messages with it and cannot be undone, so it only goes by proposal.
- `criar_agente` may carry `setorNome`: a sector created earlier in the same set, which has no id
  yet when the proposal is made.
- The autonomy of an agent and a sector may come only in part (only the mode, for example): what
  did not come stays as it is.
- In the vault, `agentes: null` means all agents may use the item.

## Consequences

- "Create a Finance role and give it to Julia", "invite Marina", "turn off the old app" and
  "take GitHub away from Rui" become an action or a proposal, with a full trail.
- The right hand covers the whole workspace. What stays on the screen only: SSO, SCIM, AI keys,
  vault values and app credentials.
- An agent with management gains no power: it stays bound to the permissions of whoever asked, and
  what cannot be undone needs a person.
