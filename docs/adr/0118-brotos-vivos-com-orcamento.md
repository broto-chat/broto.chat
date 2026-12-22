# 0118. Live Brotos with a budget

Date: 2026-12-16 · Status: accepted

## Context

In the first uses with the whole team working, the home screen had 64 `<broto-pet>`, 33 in view, all alive, and the page dropped to 9 frames per second. The time was not in JavaScript (1 ms per frame) but in painting:

- One animated Broto forced the page to repaint all the others, with each one's SVG filters and 3D hat. Even with a single one alive, the page ran at 26 frames.
- Each live Broto costs, on its own, 3 to 4 ms per frame on a machine busy with the agents.

## Decision

- Each `<broto-pet>` gets its own layer (`will-change: transform`). A live Broto repaints only itself.
- The page has a budget of 6 live Brotos (`ui/orcamentoBroto.ts`). The priority order is:
  1. the one the person touches (interactive);
  2. the one that is reacting;
  3. the one whose agent is working;
  4. among equals, the biggest.
- Off screen, a Broto does not ask for a turn. The ones left out stop in a pose.
- A reaction that arrives at a stopped Broto gives it a turn for 3 seconds. The reaction plays when it starts moving again.

## Consequences

- Measured on the machine of the person using it, with 13 agents working:
  - all stopped and isolated: close to 117 frames per second;
  - with 4 alive: 57;
  - with 8 alive: 36.
- In a long list, most Brotos stay still. The ones that matter at that moment keep moving.
- Each live Broto's 3D hat is still heavy. Drawing the small ones from photos, which are lighter, is left for the mascot repository.
