# 0192. Notch size

Date: 2026-12-18 · Status: accepted (follows ADRs 0105, 0124 and 0130)

## Context

The open notch island had a fixed width (660 pt on Mac, 660 px in the Windows window). Whoever reads a lot in the notch wanted more room, and on a small screen the island covered too much.

## Decision

- **Notch size** in Settings › This computer: Smaller (90%), Default and Larger (115%). It changes only the width of the open island. Collapsed, notice and height stay the same, and the notch page, which already adjusts to the area, just gains or loses room. No zoom, so the coordinates of the page and the helper stay the same.
- **Protocol v1:** `prefs` gains an optional `escala`, between 0.8 and 1.3; without it, 1 applies. Both sides (Swift and TypeScript) read the same examples.
- The app sends the `prefs` along with the screens: when turning the notch on and at each change.
- **Windows:** the transparent window goes from 700 to 900 px wide, to fit the larger island. Outside the island the click still passes through.

## Consequences

- One choice per computer (kept in the app config), not per person.
- To change the height one day, the page needs to know the scale; that is why it was left out for now.
