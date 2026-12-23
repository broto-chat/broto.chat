# 0124. The notch on Windows is an app window with the same page as the Mac

Date: 2026-12-16 · Status: accepted (extends ADR 0123)

## Context

The right hand's notch (ADR 0123) existed only on the Mac, in a Swift helper. On Windows there is no notch and no Swift, and the design approved for it is different: the island floats at the top of the screen, without the strip that on the Mac holds the camera's place.

## Decision

- **An Electron window**, borderless, transparent, always on top and out of the taskbar. It sits at the top of the main screen, centered on the work area, and opens the same page as the Mac (`notch-web`). The Windows package now carries that folder.
- **The helper runs inside the app** (`notchAjudante.ts`), with the same rules as the Swift helper: views, a 3 s notice, collapse after 0.6 s or 15 s, one decision at a time and the conversation only in memory. It speaks the same bridge. To the `PonteNotch`, the window is just one more process, so the server's subscription, the decisions and the conversation are the same as on the Mac. Its tests read the same examples from `protocolo/v1.json`.
- **Design:** closed, a 150 × 32 pill at 10 pt from the top. On a notice, 440 × 58. Open, 660 × 220 on the "needs you" tab and 660 × 290 on the conversation, with rounded corners and a shadow. Without the notch strip, the tabs and the close button sit below the right hand, inside the card.
- **Mouse and keyboard:** outside the island, clicks pass through the window (`setIgnoreMouseEvents` with `forward`). The page reports when the mouse enters and leaves. The window does not take focus; it only takes it while the person is in the text field, and gives it back on leaving.
- **No network:** the page only opens files from its own folder, in a session that stores nothing. Navigating and opening windows are refused. The preload only relays what the person did, and the main process checks every message.
- **The "Broto in the notch" setting** shows up on Windows and comes on. The person can turn it off. On Linux, there is still no notch.

## Consequences

- One page for both systems; what changes on Windows is the shape of the island.
- The helper's rules exist in two places (Swift and TypeScript). The same bridge examples and similar tests on both sides keep them equal.
- Not yet seen on a real Windows: the window was opened in a headless Electron, on Linux, with the closed state, the open state answering a question and the notice.

## Update: the text in step with the code (2026-12-21)

Later decisions changed parts of this one. What holds today on Windows:

- **One window per screen, not only the main one.** Since ADR 0126 (#670), the notch appears on every screen (or the ones chosen in "Notch screens"), each with its own window, centered at the top of its work area. Only the mouse's screen shows the open state.
- **Opening takes a pause** of 0.3 s with the mouse over the island (ADR 0126). Collapsing stays at 0.6 s after the mouse leaves, and only text typed in the field holds the open state.
- **The open state has a single height**, 660 × 290 on the tabs (ADR 0132, #686): the ask field is always at the bottom, and the tabs and the close button sit to the left of it, not below the right hand. There is also the meetings tab (ADR 0140).
- **The open width follows the "Notch size"** (ADR 0192, #831): 90%, 100% or 115% of the 660. The transparent window is 900 × 320 to fit the larger island. Closed (150 × 32, at 10 from the top) and notice (440 × 58) do not change.
- **The helper** lives in `apps/desktop/src/principal/notch/notchAjudante.ts`, with the window in `notchJanela.ts`.
