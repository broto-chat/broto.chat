# 0218. Runs started by outside text wait for a person

Date: 2026-12-24 · Status: accepted

## Context

A routine fired by a trigger link or a GitHub event receives text written by someone outside. The text goes in a data envelope, but the run had the same tools and autonomy as any other. In autonomous mode only the instruction to the model kept that text from turning into an action.

## Decision

- A run started by a trigger link or a GitHub event is marked as coming from outside, in the database. So is a run woken by a callback link or a watched page.
- A run woken by a finished background process keeps the origin of the run that started the process.
- In such a run, writing actions in commands, computer, messages, deleting, money, secrets, internet, apps and management ask for a person, in any autonomy mode, even for tools already allowed "always". Scheduling a later return asks too.
- The mark goes along to every run the outside run causes: background job, delegation, mention, task continuation. A promise to come back does not create a return by itself.
- Command line providers lose their own terminal and file tools in such a run, so everything goes through broto.
- A person who can approve for the agent can mark a routine source as their own system. Then its runs follow the agent's autonomy. The mark is set only by its own route, goes to the audit, and drops when the instruction changes. Agents and team import cannot set it.

## Consequences

- Existing trigger and GitHub routines in autonomous mode start asking until a person marks the source.
- Autonomous mode in normal conversations does not change.
- A callback link or page watch created by a person's request also asks before acting when it fires.
- Still open: board tasks or memory written by an outside run and read later by another.
