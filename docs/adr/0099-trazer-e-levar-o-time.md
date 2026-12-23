# 0099. Bring in and take out the team

- Status: accepted
- Date: 2026-12-15
- Related: 0031 (skills), 0048 (Broto preferences), 0084 (background)

## Context

Whoever already has a team of agents in another app does not start from zero: they have instructions
written over weeks, skills, channels with who answers what, dozens of routines and some memories.
Recreating all that by hand is what keeps them from trying broto.chat. The reverse path matters too:
whoever builds the team here wants to be able to take it to another workspace, or to another app,
without being locked in.

Other agent managers export the whole workspace into a JSON package (`*.bundle`, version 1): agents
with instructions and appearance, skills as SKILL.md, channels with their agents and who answers on
their own, routines with cron or a calendar rule, memory notes, and what was left out.

## Decision

1. **An open format of our own, `broto.time` version 1** (`packages/tipos/src/time.ts`, described in
   `docs/formato-do-time.md`): agents, skills, channels, routines and memories, each item with the
   source's `chave`. It is what we export and what the import applies.
2. **Reading another manager's package** means translating it to that format, in a pure function that
   runs in the browser (preview) and on the server (which reads the file again and is the one that
   decides):
   - an `@nickname` from there becomes an `@Name` here in instructions, routines, channels and
     memories, so mentions keep calling the right colleague;
   - a calendar rule becomes a 5-field cron when cron can write it (daily, weekly, hourly, monthly,
     yearly); one that does not fit (every 2 weeks, times with different minutes, by event) is listed
     under "Left for you to set up here", with the reason;
   - colors and eyes become Broto's color and face; the model from there does not come along;
   - the everyone channel (`general`) is `#geral` here.
3. **Preview, then apply** (`POST /api/w/:ws/time/previa` and `/time/importar`, with
   `agentes.criar`). Each item becomes `criar`, `atualizar`, `igual` or `pular` with the reason. The
   person unchecks what they do not want; what depends on something unchecked (the routine of an agent
   that does not come in) goes out with it. It applies in the order skills, agents, channels,
   routines, memories, one item at a time: an error does not stop the others.
4. **Origin kept** (table `importados`, per workspace and per importer): importing the same package
   again leaves unchanged what did not change and updates what changed at the origin. Nothing the
   import did not create is changed: an agent with the same name here makes the imported one arrive as
   "Lia 2"; a channel with the same name is adopted (the agents just join it, without touching the
   mode of those already there); a skill with the same name is left out.
5. **Security rules**: text that looks like a password or key arrives as `[oculto]` (the same filter
   as the logs), and the preview warns about it. Routines always arrive turned off; on a new import,
   the routine stays on or off as the person left it. The model from there is never used: new agents
   get the brain chosen in the preview (team default, otherwise the main agent's). An agent's memory
   goes to its own memory; the whole team's becomes a brain page.
6. **Taking the team out** (`GET /api/w/:ws/time/exportar`, with `workspace.ajustes`): agents, skills,
   unarchived channels with their agents, routines and active memories. Never included: vault, keys,
   AI accounts, connections, machines, messages, runs, usage and audit. Imported into another
   workspace, it comes back the same (the test does the round trip).
7. **The screen**: Settings › Bring in and take out the team. Only this screen says the name of the
   app the file came from, so the person recognizes it; the rest of the product, the documentation and
   the code do not mention other products. A new agent gets the shortcut "Bring a team from another
   app".

## Consequences

- A whole team (in the real test, 14 agents, 5 channels, 39 routines, 2 skills and 2 memories) arrives
  in one step, with the mentions and schedules working here.
- Importing again is safe and serves to sync while the two tools coexist.
- A new source app is just a function that translates its package to `broto.time`.
- Left for later: conversation history, agent folders as files (SOUL.md, AGENTS.md, skills/) and
  undoing a whole import (the table already says what it created).

## Note: application details

- The preview selection is a list of `tipo:chave`; without a list, everything comes in.
- An archived channel with the same name is left out (`existe`): no equal one is created and the
  archived one is not touched.
- A routine without a channel goes to the direct conversation of the importer with the agent. On
  export, a routine that posts in a direct conversation goes out without a channel.
- What came in a previous import also links the new items (a new channel receives the agent that had
  already come in).
- A skill used by only one agent stays tied to it; used by several, or by none, it belongs to the
  team.
- Without a chosen brain, team default or main agent, the agents arrive on the demo model.
