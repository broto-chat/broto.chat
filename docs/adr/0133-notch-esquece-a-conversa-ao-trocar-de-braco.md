# 0133. The app tells the notch when the right hand changes: the conversation on screen disappears

Date: 2026-12-16 · Status: accepted (completes ADR 0049)

## Context

The notch shows the quick conversation with the right hand of the workspace open in the app. When switching workspaces, the helper only cleared the conversation if the right hand's name changed. Each workspace has its own Seiva, with the same name, so one workspace's conversation stayed on screen in the other.

The helper cannot know which workspace or agent the conversation belongs to: the bridge refuses those fields on purpose (ADR 0049).

## Decision

- **A new message in version 1 of the bridge, `esquecer` (app → helper),** with no field besides `v` and `tipo`. The helper clears the conversation, the pending speech and the last failure.
- **The app decides:** it keeps track of which right hand (workspace and agent) the notch shows and sends `esquecer` before `braco` when that hand changes, whether in workspace or in agent.
- The helpers (Swift and Windows) stop comparing names.

## Consequences

- The conversation never crosses from one workspace to another, even with equal names.
- The helper still does not know where what the person writes goes.
