# 0066. The workspace color becomes the interface accent

- Status: accepted
- Date: 2026-12-14

## Context

Every workspace had the same blue. Someone in more than one team cannot tell at a glance which one
they are in. A team also wants the app in its own color.

## Decision

1. **The color changes only the accent** (`--acento` and `--sobre-acento`): links, selection,
   counters, focus and accent buttons. The rest stays the same in every workspace, because each
   color has a meaning:
   - the interface graphite;
   - the gold of Broto and of "asks you";
   - error, risk and done;
   - each agent's color.
2. **Stored once,** in `ajustes.cor` (lowercase `#rrggbb`; `null` goes back to blue). Whoever has
   `workspace.ajustes` can change it, through the same route as the other settings. The change
   goes into the history and notifies the workspace (`workspace`), and every open app repaints
   without reloading.
3. **Derived per theme, in a pure function** (`acentoDoTema` in `@broto/tokens`):
   - the color only changes in lightness, the minimum needed, in 1% steps: it darkens on light and
     lightens on dark; a rare color that does not get there in that direction tries the other, and
     if neither passes the theme accent is used;
   - the result passes 4.5:1 against the theme background and surface;
   - the text on top is white or graphite, whichever passes 4.5:1;
   - the default color returns the theme accent exactly as it was.
   The tests check the contrast of the suggested colors and of deliberately bad colors (pure
   yellow, white, black, pure red).
4. **On screen:** while the workspace is open, a stylesheet swaps the two variables in the same
   selectors as the tokens (dark, light and "system"). Outside the workspace (login, sign-in) it
   stays blue.
5. **Choice:** in Settings › General, eight suggested colors as dots, each already as it looks in
   the screen's theme. The first is the usual blue. The API accepts any `#rrggbb`.

## Consequences

- A very light or very dark color shows darker on light and lighter on dark. It does not appear as
  chosen, but stays readable.
- The workspace mark in the selector (#521) still uses the color drawn from the id. Using this
  color there waits until both PRs land.
