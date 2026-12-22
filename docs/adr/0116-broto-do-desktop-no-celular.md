# 0116. The desktop Broto in the mobile app

Date: 2026-12-16 · Status: accepted (supersedes the simplified Broto of ADR 0115)

## Context

The mobile app drew a separate Broto: the still outline, two eyes, breathing and a blink. On the web and on desktop the Broto is the one from the mascot repository (`<broto-pet>`): actions, expressions, the hat, each agent's seed, reactions to events, idle gestures, touch and petting. The person saw two different creatures for the same agent.

Putting the `<broto-pet>` in a WebView per Broto weighs too much in a list (a browser per face). The mascot engine, on the other hand, is pure TypeScript: no DOM, no clock, `Motor.amostra(t)` returns the frame ready to draw.

## Decision

- New package `packages/mascote` with the mascot engine copied without changing a line (`packages/mascote/src/motor`, outside Biome) by `bun scripts/traz-mascote.ts <pasta do mascote>`. `scripts/confere-mascote.ts` now flags when the copy falls behind.
- Around the engine, `Pet` does what the Web Component does, without a screen and with the clock from outside: catalog reactions, actions and expressions for a time with the little hop, consecutive taps (happy, excited, wink, burst of laughter, angry), petting, still gaze, the gaze following the finger and the seed from the agent id (the same hash).
- The behavior that belonged to the web (temperament, idle gesture scheduler, reactor, server event map, reactions to typing and sending) moved to `@broto/mascote/comportamento`, with no DOM, and the web and mobile use the same one. The reactor's reaction catalog now comes from the engine.
- On mobile, `ui/Broto.tsx` draws each frame with react-native-svg, layer by layer like the `<broto-pet>`: ground shadow, marks, body with light, inner shadow and rim, eyes with shine, hat and front marks. Small ones (up to 40) at 30 frames without filters, the others at 60; a single clock for all of them, stopped when the app is in the background.
- The hat comes from the photos the `<broto-pet>` uses without 3D (`/chapeus/<id>.json`, from the person's Broto), downloaded once; the drawing rises up to the hat's ceiling and overflows the box, as on the web.
- `BrotoDoAgente` carries color, state, expression, hat and agent id to everywhere that shows an agent. Live notices and the message field play the same gestures as the web.

## Consequences

- When the mascot changes, run `bun scripts/traz-mascote.ts` and mobile follows; the weekly routine warns if they forget.
- The live 3D hat (three.js) is left out on mobile: the 33-angle photos give the head turn. With no network to Broto, the Broto appears without a hat.
- SVG filters (inner shadow, rim, blur) cost on the device; that is why they only apply to Brotos larger than 40.

## Note: application details

- The `Pet` receives a clock in seconds that only moves forward. A finger on top makes the gaze follow
  the point, from -1 to 1 around the Broto, with the same curve as the `<broto-pet>`.
- Petting counts when the finger travels four times the Broto's side in 1.6 s; consecutive taps count
  within a 2.5 s window. An action or expression played as a reaction lasts as long as in the Web
  Component, with a little hop that whoever draws consumes.
- The still gaze accepts a name (cima, baixo, esquerda, direita, frente) or "x,y" from -1 to 1; anything
  else is none.
- Outside the browser (mobile), the behavior asks nothing of the environment: no reduced motion and
  the screen always in view, unless whoever creates the scheduler or the reactor says otherwise.
