# 0171. Motion by token

Date: 2026-12-17 · Status: accepted

## Context

The web app animates with loose values: durations between 0.12 s and 0.5 s and hand-written curves in
four CSS files, each animation with its own reduced-motion block (some stop, others only get slower).
The modal, the update strip and the news appear and disappear at once, and no component animates on
exit. Two different animations had the same name (`balao-entra`), and the one that loaded later
erased the other. Only the notch has designed motion (ADR 0105), with its own springs that never
reached the web.

## Decision

- **Durations and curves are tokens** in `packages/tokens` (`duracoes`, `curvas`) and CSS variables
  (`--duracao-*`, `--curva-*`), with a test that checks both sides:
  - fast 120 ms (small change, hint), normal 180 ms, slow 240 ms;
  - enter 240 ms and exit 160 ms: what opens enters a bit slower than it leaves;
  - wait 400 ms: the time before showing a "loading", so it does not flash on a short wait;
  - curves `sai` (fast at the start, settles slowly, the default), `ida-e-volta`, and `mola` and
    `volta`, the same as the notch.
- **Hover changes color without a transition.** Transitions are for what moves, resizes or appears.
- **Entering shifts little:** `--desloca-entra` (6 px) and `--escala-entra` (0.96).
- **Reduced motion in one place:** inside `prefers-reduced-motion`, durations become 0.01 ms and the
  shift and scale vanish. Animations still fire `animationend`, so whoever waits for the exit to
  unmount needs no special case.
- **Rule `movimento-so-por-token`** in `broto.json`: a loose duration or `cubic-bezier` in the web
  app's CSS is rejected, with a ratchet for the old cases.

## Consequences

- Changing the app's rhythm means changing a token; reduced motion applies to every animation that
  uses the tokens.
- A looping animation (spinner, agent pulse) has its own duration and enters the tokens when it is
  converted.
- The 93 old cases go down in the ratchet as each screen is touched.
