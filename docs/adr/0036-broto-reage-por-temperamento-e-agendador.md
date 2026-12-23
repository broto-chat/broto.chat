# 0036. Broto reacts by temperament, with a single scheduler and priority

- Status: proposed
- Date: 2026-12-11

## Context

The mascot has 59 reactions, a per-agent `semente` and 3D hats (PR #182). But in the list all the
Brotos blinked and looked around together, and almost no platform event became a reaction. The decision
of when to react belongs to the platform, not the mascot. The briefing in #416 describes the problem and the
event map.

## Decision

- **Temperament computed, not stored.** `temperamento(agenteId, expressao)` is a pure, memoized function
  (`apps/web/src/ui/temperamento.ts`): the expression's base profile, varied by a stable
  draw (FNV-1a hash of the id): interval ±20%, weights ±30%, up to two quirks zeroed, at
  least three idle gestures. No new field, no migration.
- **Single scheduler** (`ui/agendador.ts`) for the page: one `setTimeout` for the next deadline,
  never `requestAnimationFrame`. At most 2 Brotos in an idle gesture at the same time; first
  deadline delayed by 0 to 6 s. It does not register a Broto smaller than 24 px; it does not react when frozen, off
  screen, with the tab hidden or with reduced motion. Only `parado` and `esperando` get an idle
  gesture. At night `boceja` and `cochila` weigh more.
- **One entry point, `reage`** (`ui/Broto.tsx`), with priority (`evento` > `ponteiro` >
  `ocioso`), minimum interval (the same reaction on the same agent every 8 s; an event on the same agent
  every 1.5 s) and a swap by temperament. An event goes to all of the agent's Brotos; an idle and a
  pointer gesture go to only one (`so`).
- **Pointer** only with `(hover: hover)`, on the agent card, with a 600 ms pause and the temperament's
  chance.
- **SSE events** go through `uma(chave, valor, …)`, so the resend on reconnect does not repeat
  the gesture.
- **Privacy.** The typed text is read only in the browser to choose the gesture (regex for laughter
  and praise). Nothing goes to the server or the log.
- **Engine untouched.** The catalog ids are a contract; an unknown id is ignored (the element's `reage`
  returns `false`). A new reaction is requested from the mascot repository.

## Consequences

- Agents start to look different without storing anything; changing a base profile changes all of them at once.
- A single scheduler limits the cost and allows the cap of 2 gestures together; the price is a global
  module to test with a fake clock.
- Out of scope, to be decided later: hat per agent (field and migration), editable temperament and
  the model itself choosing the gesture.

## Note: implementation details

The behavior moved to `packages/mascote/src/comportamento` (ADR 0116). What used to be in
code comments:

- **Night** is from 0h to 6h, local time: `boceja` and `cochila` weigh 2.5 times as much and are added for everyone,
  with weight 0.5, even for those who do not have them in their routine.
- **Busy** (thinking or working, the engine already animates the action) only does `confere-lista` or
  `carregando`, every 20 to 40 s. **Sleeping**, only `cochila`, every 60 to 120 s. With the cap of 2
  gestures together, the next one waits 1 to 3 s.
- **Faces added to the mascot later** (surpris, hilare, colere, triste, effraye, confus) use the
  profile of the nearest neighbor. The stable draw is the 32-bit FNV-1a hash of the id and the expression,
  the seed of a mulberry32 generator. A reaction duration missing from the table is worth 2.5 s.
- **Person's reaction** (`daPessoa`, when sending a message) goes ahead of the window between events and
  holds the server events until it finishes, so the laughter and the praise are not lost. It is never left
  pending; among pending events, the last one wins. The intervals count between calls, not between the
  Brotos of the same call, and the temperament swap applies per Broto. With reduced motion only the `olhar` and `plataforma`
  groups play, and no idle gestures.
- **Sending:** the send gesture plays before the reply, to beat the server events; if the send
  fails, Broto does `ops`, so it does not celebrate a message that did not go out.
- **Typing:** `acompanha-digitacao` on the first key and every 4 s, stopping 1.5 s after the
  last one. If the first key wakes the agent, the gesture waits 600 ms, the time for Broto to open its eyes
  in `<broto-pet>`; `para` (field unmounted or message sent) cancels that wait.
- **Server events:** a run seen for the first time already ahead (page reloaded) does not
  react; a reopened task reacts again when it is completed; the peek goes to up to 2
  visible Brotos of other agents.
