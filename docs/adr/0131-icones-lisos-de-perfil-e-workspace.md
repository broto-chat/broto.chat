# 0131. Flat icons for the person and a symbol for the workspace

- Status: accepted
- Date: 2026-12-16

## Context

The account button, at the bottom of the rail, showed the team's animated Broto, the same for everyone. The little workspace square showed the name's initials on a muted color: two teams with the same
initial looked identical in the switcher, and there was no way to set the team's logo.

## Decision

1. **A single set of flat icons,** in `@broto/tipos` (`icone.ts`): 15 shapes (the first is the
   resting Broto, drawn with the same formula as the mascot) and 12 agent colors (cream is left
   out, it disappears on the light theme). An icon is stored as `icone:<forma>:<cor>`.
2. **The person** stores the icon in `foto`, in place of the image. Anyone who has not chosen sees the golden Broto.
   This avatar fills the account button on the rail; the blue dot signals when something is waiting for the person,
   which the animated Broto used to show.
3. **The workspace** gets `ajustes.simbolo` and `ajustes.logo`. The logo, when there is one, wins; otherwise,
   the symbol. A new workspace is born with a random shape and color; an old one, with no symbol, uses one derived
   from its id, always the same.
4. **Broto belongs to the person only.** The random draw, the symbol derived from the id and the choice in settings never
   yield Broto, and the API refuses it. Several teams with the mascot on screen cannot be told apart, and the person's
   default avatar is already it.
5. **Asking for the logo:** with no logo, anyone with `workspace.ajustes` sees a "+" on the little square and "Add
   logo" in the switcher menu, which leads to Settings › General. The image is scaled down to 128×128 PNG
   in the browser, to keep transparency and fit in the settings.

## Consequences

- `ajustes.logo` travels with the settings in every workspace response. The downscale in the browser and the
  150 KB limit in the API keep that small.
- The workspace mark no longer uses the accent color (ADR 0066) or the initials.
- The mobile app does not yet show the person's icon or the workspace symbol.
- The symbol derived from the id uses the FNV-1a hash: ids generated in sequence, with the same beginning, still
  land on different symbols.
