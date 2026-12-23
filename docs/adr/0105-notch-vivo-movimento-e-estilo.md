# 0105. Living notch: motion and style of the island

- Status: accepted
- Date: 2026-12-15
- Related: 0039 (Mac notch), 0049 (quick chat in the notch)

## Context

The notch page redid everything on each scene: the content swapped all at once while the island was
still growing, the Brotos were remounted on every update (a run changing step was enough), the
island opened and closed with the same spring, and the cards were flat gray. The person's Broto
preferences (`olhosSeguem` and `reacoes`) arrived in the scene and the page did not read them, and
the result of an allow or deny (`mudou`, `erro`) did not show on the card either.

## Decision

Only the notch page changes (`apps/desktop/notch/web`); the protocol, the geometry and the Swift
stay.

1. **Two springs.** Growing: 520 ms with a little overshoot; shrinking: 340 ms, direct.
2. **Layered content.** The content stays centered in the notch and at its final size. When the view
   changes, the old one leaves in 160 ms (fades, blurs, shrinks 3%) and the new one enters in
   300 ms, 160 ms later; the header last; the agent pills one by one (35 ms between them).
3. **Brotos as actors.** The `<broto-pet>` elements live on their own layer and move to the place
   the view reserves. A new scene does not remount them; the team's Broto slides from the notch tab
   to the empty card, growing. The body stays with the mascot engine alone: here the box moves,
   never the pose.
4. **Style.** Concave 14 pt ears at the top corners (the island flows into the screen edge); a veil
   in the color of what each card says, rising from the bottom (attention, work, done, error); a
   halo in the state color behind the card Brotos; agent pills tinted with each one's color; pill
   buttons that sink when pressed. Colors come only from the tokens; the island's black is the
   hardware's, so it vanishes into the notch.
5. **The step thread.** The current step shines (a light band crosses the text every 2.2 s); when it
   changes, the new one rises 30 pt in 450 ms and pushes the old one out.
6. **Notice.** A mark in the color of what happened, a veil and a stroke that counts the notice's
   3 s without restarting on each scene.
7. **Gestures.** Opening on empty: it looks around the room. One click: double blink; three within
   1.7 s: grumpy; pointer resting on top for 1.9 s: shy. The team that wakes up, finishes or goes
   back to work gets a gesture. All from the mascot's catalog.
8. **Preferences and result.** `reacoes: nenhuma` silences the gestures; `poucas` keeps only those of
   notices; `olhosSeguem: false` releases the gaze. `mudou` and `erro` show in place of the request
   text.
9. **Seasonal hat** on the team's Broto: witch in October, winter cap in December until the 26th.
10. **Reduced motion and battery saver** turn off slides, shines, entrances and the stroke.

## Consequences

- The notch looks like a single object: island, content and Brotos move together.
- Measured on a bench page in Chrome, with the animations paused at 80, 200, 330 and 520 ms.
