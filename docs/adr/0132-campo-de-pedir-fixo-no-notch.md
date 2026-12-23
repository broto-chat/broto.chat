# 0132. The ask field always sits below the open notch

Date: 2026-12-16 · Status: accepted (corrects ADR 0049 on the field's placement)

## Context

The field for asking Seiva something appeared in two places: in the "All caught up" state of the "needs you" tab and inside the conversation card. "Open in app" requests only leave the queue when the person opens them in the app, so the queue is almost never empty and the field on the first tab almost never showed. To ask something, the person had to find the conversation tab.

## Decision

- **A single field, below both tabs,** visible whenever the notch is open. The vault notice stays below it (ADR 0049).
- **The open state has the same height on both tabs:** the strip, the 200 pt card, the field (70 pt) and the border. It is the height the conversation already had; the "needs you" tab grows 70 pt and switching tabs no longer changes the size.
- On Windows, with no strip on top, the tabs and the close button sit to the left of the field.

## Consequences

- Asking Seiva no longer depends on the queue being empty or on switching tabs.
- The size calculation loses the tab: the Swift helper and the Windows one no longer need to know which tab is open to measure the notch.
