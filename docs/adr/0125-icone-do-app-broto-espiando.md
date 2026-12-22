# 0125. The app icon is the peeking Broto; the whole Broto becomes the logo

Date: 16/12/2026 · Status: accepted (changes the icon from #633)

## Context

The app icon was the whole Broto, centered on the plate. Side by side with other apps' icons, it looked small and generic. The peeking Broto, larger, tilted and coming out of the plate's bottom edge, is recognizable already at 32 px.

## Decision

- **App icon** (phone, Mac, Windows and Linux): the same golden glass Broto as before, the dark plate and the shine, but with the Broto tilted 12° and cut by the bottom edge, eyes in view.
  - Mac: `apps/desktop/recursos/icone.svg` is the source of `icone.png` and `broto.icns`, on the macOS grid (824 plate in 1024, with shadow).
  - Windows: `broto.ico` with a nearly full plate, from 16 to 256 px.
  - iOS: square `icone.png` with no transparency; the system rounds the corners.
  - Android: the adaptive icon in two layers, `icone-fundo.png` (the plate) and `icone-frente.png` (the Broto, cut at the bottom edge of the visible area).
- **Phone splash screen:** the whole Broto, centered (`abertura.png`), because the splash screen shows the drawing without a plate.
- **Product logo** (site and materials): the whole Broto in a cleaner version, with a neutral graphite background, a single light at the top and soft reflections in the eyes. The files stay with the brand, outside the app.
- The installable web version's icons (`apps/web/public/icones`) stay as they are.

## Consequences

- The app stands out better in the Dock, on the taskbar and on the home screen.
- The generated files (PNG, ICNS, ICO) come from the SVG; if the drawing changes, regenerate all four.
