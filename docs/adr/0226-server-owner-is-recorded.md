# 0226. The server owner is recorded

Date: 2026-12-24. Status: accepted.

## Context

The server owner can update the installation and see the disk. The role was worked out on every
request from team membership, although it belongs to the installation and not to a team.

## Decision

The database keeps one person as the server owner. It is the first account created on a server with no
accounts. Existing installations record, by migration, the earliest owner of the oldest team. Only that
record counts.

## Consequences

- Changes to teams and accounts do not move the role.
- Other owners of the oldest team no longer have the role.
- If the recorded account no longer exists, the server has no owner: nobody updates it from the screen.
  Automatic updates keep their setting. Moving the role is left to its own decision.
