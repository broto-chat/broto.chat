# 0130. On a screen without a notch, the Mac draws a notch

Date: 2026-12-16 · Status: accepted (corrects ADR 0039)

## Context

ADR 0039 put a pill at the top of screens without a notch (Macs without a notch and external monitors). With the notch on every screen (ADR 0126), the pill ended up next to the real notch, looking different. The notch page also always drew the pill flush against the top of the panel, without the gap the layout math called for, so it looked glued to the edge.

## Decision

- **On a screen without a notch, the helper draws a notch:** default width (184 pt), centered, flush with the top and as tall as the menu bar, with the same tab on each side as the real notch.
- The island looks the same on both kinds of screen: straight top corners, ears that flow into the edge and rounded bottom corners. The pill leaves the Mac.
- Nothing changes on Windows: the island floats below the top (ADR 0124).

## Consequences

- A single position calculation for Mac screens; the measured notch and the drawn one go through the same path.
- On a screen without a notch, the island covers the middle of the menu bar at its height, just as the real notch does.

## Update: the text caught up with the code (2026-12-21)

The drawn notch stays as decided (184 pt, centered, as tall as the menu bar, with a 44 pt tab on each side). What changed around it:

- **Hidden menu bar** (hides itself or full screen): with no height to measure, the drawn notch uses 24 pt (`alturaBarraPadrao`), the same rule the panel already had before this decision.
- **The panel has one extra ear on each side** (14 pt, #732): with the exact width of the open state, the ears that flow into the edge were being clipped. The open state and the notice sit 14 pt from the panel edge.
- **The open width follows the "Notch size" setting** (ADR 0192, #831): 660 times 0.9, 1 or 1.15. The calculation is the same for the measured and the drawn notch.
- **On Windows**, the closed island is still a pill and the open one floats 10 from the top; what changed there is in the update to ADR 0124.
