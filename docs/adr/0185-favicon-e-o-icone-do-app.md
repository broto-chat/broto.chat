# 0185. The favicon is the app icon, plate only

Date: 12/17/2026 · Status: accepted (changes part of ADR 0125)

## Context

ADR 0125 replaced the app icons with the peeking Broto and left the web version icons as they were. The favicon (`apps/web/public/icones/broto.svg`) was still the old Broto: a golden egg on a transparent background, filling less than half of the frame. In the browser tab, at 16 px, it became a yellow dot with no eyes, and did not look like the app.

## Decision

- The favicon is the app icon (`apps/desktop/recursos/icone.svg`) cropped to the plate: a `viewBox` of only the 824 plate, without the macOS grid margin and without the shadow. The plate fills the tab and the Broto, the eyes and the dark background stay legible at 16 and 32 px.
- If the app icon design changes, generate the favicon again with the same crop.
- The PNGs of the installable version (192, 512, maskable and apple-touch) stay as they are for now.

## Consequences

- The browser tab shows the same icon as the Dock and the taskbar.
- The favicon has its own background: on a light or dark tab, the dark plate shows.
- The SVG weighs about 36 KB, because of the Broto outline; the browser caches it.
