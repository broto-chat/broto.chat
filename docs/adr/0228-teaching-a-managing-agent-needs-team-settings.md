# 0228. Teaching an agent with management access needs the team settings

Date: 24/12/2026. Status: accepted.

## Context

Instructions, skills, memories and routines make up what an agent reads and runs. For an agent with management access, changing the instructions already needs the permission to change the team settings.

## Decision

The same rule holds for the skills, memories and routines of that agent: on screen, on team import, on changes proposed in conversation and in the agent tools.

- A team skill (no agent) is read by everyone, management included. Without the settings permission it can still be created, but as a proposal that someone with the permission turns on.
- A return the agent schedules is a routine, and a routine runs on behalf of the agent's owner. So an agent with management access only schedules one when whoever asked has the permission.
- Page and link watchers do not change: they already run on behalf of whoever asked.

## Consequences

Without the permission, a person cannot ask that agent to memorize something or to come back later. Lifting the limit on returns needs the routine to record who asked.

Wiki and notes are outside this rule.
