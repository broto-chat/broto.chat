# 0228. Teaching an agent with management access needs the team settings

Date: 24/12/2026. Status: accepted.

## Context

Instructions, skills, memories and routines make up what an agent reads and runs. For an agent with management access, changing the instructions already needs the permission to change the team settings.

## Decision

The same rule holds for the skills, memories and routines of that agent: on screen, on team import, on changes proposed in conversation and in the agent tools.

- A team skill (no agent) is read by everyone, management included. Without the settings permission it can still be created, but as a proposal that someone with the permission turns on.
- A routine written or rewritten by someone without the permission records that person and runs on their behalf, not on behalf of the agent's owner. Delegations, watchers and returns born from that run inherit the same person. Someone with the permission who rewrites the instruction lifts the limit. Changing only the schedule never lifts it or moves it to someone else.
- A return the agent schedules is a routine. An agent with management access only schedules one when whoever asked has the permission.
- Importing a team again never moves a skill into an agent with management access without the permission.
- Page and link watchers do not change: they already run on behalf of whoever asked.

## Consequences

Without the permission, a person cannot ask that agent to memorize something or to come back later. Their routines use their own permissions, limits and budget. Routines that existed before this decision record nobody and keep running on behalf of the owner.

Wiki and notes are outside this rule.
