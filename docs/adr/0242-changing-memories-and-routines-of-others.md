# 0242. A memory or routine is changed by who created it or looks after the agent

- Status: proposed
- Date: 2026-12-26

## Context

An agent is shared: several people see it, talk to it and teach it. Its memories and routines shape
what it does for all of them, so changing one needs a rule about whose it is.

## Decision

- Each memory and routine records the person who created it. A person creates one on screen or through
  a team import. What an agent creates has no author.
- Editing or deleting a memory, and editing, deleting, running, pausing or giving a new address to a
  routine, is for its author or for who looks after the agent (responsible for it, or allowed to edit
  agents or organize the team). This adds to the permissions each action already asks for.
- Undoing a change that created a routine deletes it, so it follows the rule of deleting.
- An item with no author counts as someone else's.
- Creating stays as it was: who sees the agent, talks to it and has the permission.
- Importing a team again only writes memories and routines of agents the person sees and can talk to,
  and only changes what they could change on screen. The rest is skipped with the reason.
- The screens offer each action only to who the server accepts.

## Consequences

- Items created before this have no author, so only who looks after the agent changes them. Filling the
  author from old records would be a guess.
- A person can no longer remove a memory the agent saved from their own conversation unless they look
  after the agent.
- Approving that a routine trusts its source stays with who approves for the agent.
