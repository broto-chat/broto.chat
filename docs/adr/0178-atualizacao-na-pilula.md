# 0178. Update in a pill at the foot of the sidebar

Date: 2026-12-17 · Status: accepted (changes the screen of ADR 0058)

## Context

The new version of the app or the server showed up in a strip at the top of the screen, over the work,
and the desktop app downloaded the whole version without saying how much was left.

## Decision

- **Slot `rodapeDaLista`** in the functions (next to `faixas` and `fundo`): what goes at the foot of
  the sidebar, below the list.
- **The strip becomes a pill** in that slot: "Version X of the app" with Update, "See how" for the
  server without a button, an X for later (remembered per version, as before) and "Try again" with the
  error.
- **Download progress:** the desktop app downloads the new version in chunks and puts
  `atualizacao.baixando` (version, done, total) in the state, notifying the screen at every percentage
  point. The pill shows "Downloading X", the percentage rolling digit by digit and a thin bar at the
  bottom.
- The text swaps by rising 4 px with a slight blur; all with the motion tokens (ADR 0171).

## Consequences

- The work area no longer loses height to the strip.
- In the collapsed (compact) sidebar the pill does not appear; the Version section in Settings still
  has everything.
