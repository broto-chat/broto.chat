# 0052. The Broto in the app and the notch follows broto-chat-mascot to the letter

- Status: accepted
- Date: 2026-12-14
- Supersedes: 0048 (Broto preferences on the server)

## Context

The app's Broto had gained its own layers on top of the mascot: a catalog of "moods" and poses
(`reacoes.js`), per-person preferences (size, following eyes, reaction filter) stored on the
server, free color in `#rrggbb`, hat color, five extra hats and, in the notch, its own animation
(`vivo.js`) with blinking, breathing, jumps and dizzy spells made by hand. Each layer duplicated
what the mascot engine already does and left the Broto with two ways of moving.

## Decision

**Only the broto-chat-mascot engine draws and animates.** The app and the notch use `broto-pet.js`,
`chapeu3d.js` and the hats the mascot generates, with no catalog or animation of their own.

- **Gestures:** the 59 in the mascot catalog (`customElements.get('broto-pet').reacoes`), played by
  `el.reage(id)`. The app only decides when: temperament per agent, idle scheduler, priority and
  minimum interval, platform events, pointer and keyboard (as it already was).
- **Schedule:** each Broto receives `semente` (the agent id; in the notch, the role), and the engine gives each one
  its own blinking and glances.
- **Per-agent appearance:** color (the mascot's 13) and hat (none, christmas, witch), which the person
  changes in Appearance. The face is automatic (`expressaoAutomatica`): one of the least used in the workspace,
  among the ten with their own temperament; there is no screen to choose it. Free color and hat color are removed (migration deletes `cor_livre` and `chapeu_cor`).
- **No per-person Broto preferences:** removed are `GET/PUT /api/broto/prefs`, the `broto-prefs` event, the
  Settings › Notch and reactions section and the `broto_prefs` table. Reduced motion follows the system.
- **Notch:** the page only chooses where the Broto looks (`look`, with the mouse coming from Swift) and which
  catalog gesture to play (request, delivery and failure notice; opening the island; repeated clicks). The
  Swift helper still accepts the `prefs` message of protocol v1, but the app no longer sends it; removing it
  from Swift waits until there is a Mac in CI. (Update 12/21/2026: the app went back to sending `prefs`
  with ADR 0192, #831, now carrying `escala`, the notch size.)
- **Parity checked:** `scripts/confere-mascote.ts` compares ids and the `broto-pet.js` hash with the
  mascot repository. Colors and expressions come from the mascot's `public/broto/tokens.json` and must be
  equal; hats come from `src/motor/acessorios.ts` and the app only needs to offer a subset
  (ADR 0048). It also checks that the engine copied into `packages/mascote` is the mascot's (ADR 0116). The
  `broto-pet.js` is a reproducible build of the mascot: same code, same hash. It stays out of
  `ci:local` and does not block PRs, because it depends on the network and on another repository: it runs in the
  `mascote` workflow, every week and on demand.

## Consequences

- One single way for the Broto to move, the same in the mascot, the app and the notch.
- An animation or gesture change happens in broto-chat-mascot and reaches the app by copying the build.
- Anyone who had a free color or hat color goes back to the palette color and the hat in its natural color.
