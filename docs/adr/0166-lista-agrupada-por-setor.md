# 0166. Sidebar list grouped by sector, type or activity

- Status: accepted
- Date: 2026-12-17

## Context

The sidebar list mixed agents and channels in a single queue, ordered by activity. With more agents
and sectors, it became hard to find who belongs to which area and to tell direct chats from channels.

## Decision

- The list gets a "Group by" option: Sector, Type (agents and channels) or Activity (the previous
  queue). The choice and the collapsed groups are stored in the browser. Pinned items stay at the
  top, outside the groups.
- A channel has no sector in the database. Its sector is derived from the channel's agents: when all
  of them belong to the same sector, the channel goes into it; otherwise it goes to "Whole team".
  This way nothing changes in the database or the API, and the channel follows when an agent changes
  sector.
- Grouping respects the person's scope. The panel already arrives filtered (the sectors and agents
  they can see), and the Sector option only appears for people who see agents from two or more
  sectors. Someone who only sees their own sector, or only their own agents, gets Type and Activity.
  An agent outside the scope does not count when deciding a channel's sector.

## Consequences

- A channel with agents from different sectors lands in "Whole team", even if it belongs to one area.
  If that becomes a problem, the next step is a sector of its own for the channel, stored in the
  database.
