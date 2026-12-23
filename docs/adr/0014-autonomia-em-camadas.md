# 0014. Layered autonomy: mode, rules per category and ceiling

- Status: accepted
- Date: 2026-12-10

## Context

broto.chat is built for agents to work on their own. Until now there was a single rule per
workspace (ask for approval on the risky, on everything that writes, or on nothing) and a list of
"always approved" tools per agent. That does not work for a company with several departments:
finance wants no payment to go out without approval, the product team wants to release everything,
a new agent needs a short leash, and the admin wants to make sure nobody leaves their own
department 100% loose.

We looked at how Claude Code solves the same problem: modes as a baseline and allow, ask and deny
rules per tool, evaluated in the order deny → ask → allow. A deny rule blocks in any mode.

## Decision

**Three layers: workspace, department and agent.** Each one has a mode and rules. The mode comes
from the most specific layer that set it (the agent beats the department, which beats the
workspace). The workspace has a ceiling: whoever asks for more than it allows stays at the
ceiling.

**Four modes**, from most watched to most free: Supervised (asks for everything, except reading
what belongs to the team), Careful (asks for what changes something), Balanced (asks for what has
medium or high risk) and Autonomous (asks for nothing). "Release everything" is Autonomous with no
rules.

**Rules per action category or per tool.** The categories are money, outgoing messages, deleting,
passwords and keys, terminal, screen and browser, internet, apps, other agents, files, tasks and
knowledge. A tool's category comes from its name first (refund, send, delete weigh more) and then
from its group. That is why a new tool from a connected app already lands in the right category.

**Decision order.** A deny or ask rule from any layer beats everything, and the department and the
agent do not undo what the workspace locks. Then comes the agent's "always allowed", then an allow
rule (from most specific to most general) and finally the mode. An action that only a person can
do (typing a secret) always asks.

**Temporary mode.** Any layer can become autonomous for 1 hour, 4 hours or until the end of the
day and returns by itself.

**An approval request that expires.** The workspace chooses how long a request waits before
becoming a decline. The agent still knows what was missing.

**Always explain.** Every approval request keeps the reason ("Workspace rule: Money → always ask
for approval", "Ana's careful mode (changes something)"). "Approve and always allow" only appears
when no ask rule is in the way. The screen shows the effect of each layer (what the agent does on
its own, what it asks for, what it never does) and a table of all agents with the sensitive
categories.

**Its own permission.** Changing the autonomy of a department and an agent asks for "Change
autonomy". The workspace's asks for "Workspace settings". Looking after an agent is not enough.

## Consequences

- The same engine serves the solo user (one click on "Release everything") and the company with
  hundreds of agents (central ceiling and rules, exceptions per department).
- The decision is a pure function in `@broto/tipos` (`decide`): engine, server, demo and screen
  give the same answer.
- The old settings (`aprovacoes`) are converted on read: "nothing" becomes Autonomous with no
  rules.
