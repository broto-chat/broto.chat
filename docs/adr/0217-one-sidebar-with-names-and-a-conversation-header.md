# 0217. One sidebar with names, and a header on each conversation

- Status: accepted
- Date: 2026-12-24
- Related: 0026 (familiar layout with its own identity)

## Context

The app had four layers of navigation on screen at once: a tab bar, a rail of icons, a list of
conversations with filters and grouping options, and the agent panel open by default. The same
pending request showed up in several of them, and the conversation had the narrowest column.

## Decision

1. **One sidebar** (264px, 68px when collapsed) holds the workspace, search or ask, the pages by
   name and the agents. It replaces the tab bar, the icon rail and the list.
2. **Agents are grouped by what they need from you**: pinned, needs you, working, then sectors and
   channels. The filters and the "group by" switch are gone. Archived chats are a link at the end.
3. **Each conversation has its own header** with search, the other actions and "Details". The agent
   panel starts closed. The model and effort sit under the message field.
4. **On the phone** the bottom bar has four items: chats, inbox, work and more.

## Consequences

- Browser-like conversation tabs and the back and forward buttons are removed. The search (⌘K)
  and the sidebar open any conversation.
- The order inside a group follows the latest message, so an agent moves between groups as its
  state changes.
