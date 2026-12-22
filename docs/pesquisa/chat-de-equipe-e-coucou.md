# Team chat and coucou: what broto.chat lacks and what to take for the notch

Reading of the code of both repositories on 2026-12-11 (shallow clone of the default branch), compared with
[produto.md](../produto.md), the ADRs in `docs/adr/` and the code on `main`. It complements
[concorrentes.md](concorrentes.md), which already describes the Team chat stack.
A competitor is an experience reference: no line from here becomes our code.

- Team chat: public AGPL repository (about 250 ADRs, 2,348 test files)
- coucou: https://github.com/Louis-CFM/coucou (notch app, 292 Swift files, about 105 thousand lines)
- broto.chat today: 37 tables, 85 test files

## 1. Licenses: what can and cannot be done

| | Team chat | coucou |
|---|---|---|
| Code | AGPL-3.0-only, with CLA and a separate commercial license (`COMMERCIAL.md`) | MIT |
| Extra term | section 7(b): every copy or derived work with an interface must show in About an attribution to the original project and the owning company | none in the code |
| Brand and art | name, logo, symbol and icons are a trademark (`TRADEMARKS.md`) | the name "Coucou", "Mochi", the character, icons, sounds and media are reserved (`LICENSE-ASSETS.md`) |

**Team chat.** The AGPL is compatible with ours (ADR 0003), but copying any piece would bring
three costs: the mandatory attribution in About, the loss of the right to license that piece
commercially (our CLA only covers what is ours) and breaking the "our own code" principle.
Rule: **read to understand the idea, never copy code, tests, interface texts, icons or
tokens**. Ideas, flows and architecture decisions (what an ADR decides) can be rewritten from
scratch by us.

**coucou.** The MIT code can legally be reused, keeping the copyright notice and the
license. Still, because of "our own code", the rule is the same as ADR 0039 (which only allows
DynamicNotchKit): **read and learn, write our own**. If one day an MIT piece is copied,
it goes in a separate file with the MIT notice at the top and in the third-party list, with an issue and
justification. **Never** use Mochi, the name, the sounds, the icons or the images.

## 2. Team chat against broto.chat

### 2.1 Risks we found in our code by comparing

1. **Outside content reaches the model unmarked.** `abrir_pagina` strips only `<script>` and `<style>`
   and delivers the rest (`packages/motor/src/ferramentas.ts`, near line 316); `navegador_ler`
   returns the page text directly. Hidden text (`display:none`, `aria-hidden`, color equal to the
   background, bidi or invisible characters) goes through whole. Team chat solved this in ADR 0117:
   a single HTML converter that discards what the person does not see, a cleaner for characters
   that hide or reorder text, and all outside content inside an envelope that the model is
   instructed to treat as data. Without that, a page can tell the agent to use the vault or call
   an API.
2. **`chamar_api` and `abrir_pagina` reach any address.** With `sitesLiberados` empty
   (default), `siteLiberado` allows everything (`ferramentas.ts`, line 1205): `localhost` (the server's own API),
   the VPS's internal network and the cloud metadata address (`169.254.169.254`). Team
   chat blocks private addresses, loopback, link-local, CGNAT and metadata by default, and
   allows exceptions by list (ADR 0210). The `urlSegura.ts` we have protects something else (the personal
   token over HTTP).
3. **The monthly ceiling is stored, but not enforced.** `tetoMensal` exists in the settings
   (`apps/server/src/app.ts`, line 1316) and shows up for the agent, but nothing in the engine checks it
   before calling the model. Team chat reserves the worst-case cost in a transaction before
   each call and refuses without contacting the provider when it does not fit (ADR 0012).
4. **Tests.** 85 test files against 2,348. They also check in CI the migrations
   (`check:migrations`), the boundaries between packages (`check:boundaries`) and the dependency licenses
   (`check:licenses`), and have agent behavior evaluations (`eval:*`).

### 2.2 What they have and we do not (or do worse)

| Area | In Team chat (ADR) | In broto.chat today |
|---|---|---|
| Message origin | each message stores how it arrived; only words typed by the person teach memory or grant permission (0250) | `mensagens` does not store origin |
| Approval order | approved actions run in the requested order, even if approved out of order (0182) | not guaranteed |
| Autonomy brakes | "asking is waiting"; a repeated alert becomes a summary, not work; limit on started work (0131) | layered autonomy (0014), without these brakes |
| Handoff that returns | a handoff between agents is a tracked line that returns by itself with the result (0095) | `delegacoes` exists; checking return and deadline is missing |
| Memory that proves itself | memory with confirmation, usage scoreboard and "no result asserted without the call that produced it" (0167) | memory with state; no scoreboard |
| Confidential result | a marked server's reply seals the conversation that read it (0190) | none |
| Drive | trash, who sees and who edits, share links (0111, 0157, 0202) | Library with deliveries, without trash or sharing |
| Live files | documents, spreadsheets, presentations and canvases editable by people and agents (0196, 0200, 0276) | none |
| Dashboards | dashboards and widgets that update (0135) | none |
| Blocks in the conversation | interactive blocks, polls and choice cards (0113, 0124) | native card (0032), without polls or choices |
| Errors and usage | app error report and product analytics (0104, 0274) | `observabilidade.ts` and metrics on the server |
| Computer | computer that sleeps and wakes, offline-computer notice, maintenance (0161, 0241, 0257) | machines with state; no sleeping or notice |
| Outside the app | Telegram, WhatsApp and others as a conversation surface (0187) | none |
| Phone | native app, push directly to Apple and Firebase (0071, 0152, 0178) | Web Push planned (#478), phone in Phase 3 |
| Languages | 14 languages (0122) | Portuguese |
| Voice | transcribed voice messages (0100) | none |
| Code | code sessions with a worktree per mission (0044, 0215) | none |
| Export | import and export the workspace (0055) | system backup (`/api/sistema/copia`) |

### 2.3 Where broto.chat is already ahead or tied

Local first with SQLite and sign-in on this computer without a password (0004, 0035); the living Broto with
temperament and reactions (0036); SSO with SAML and SCIM (0019); vault with the secret outside the model (0011);
MCP bridge for Claude Code (0025, 0027); several AI accounts with failover (0028).

## 3. coucou against ADR 0039

coucou solves the same problem (a panel in the notch that shows agents and asks for approval) in
Swift 6, SwiftUI and AppKit, **with no third-party dependencies at all**. Reference files:
`NotchBuddy/Sources/App/IslandWindowController.swift`, `IslandStateMachine.swift`,
`IslandPlacement.swift`, `IslandDisplayChoice.swift`, `ApprovalQueue.swift`, `HookServer.swift`.

### 3.1 Adopt (as an idea, written by us)

1. **Pure logic separated from AppKit, with tests.** State machine, geometry, screen choice
   and approval queue are types without AppKit, tested by scripts (`scripts/test-island-*.sh`,
   `test-approval-queue.sh`, `test-display-choice.sh`). For us: a Swift target for logic only with
   `swift test` in the `mac` job, next to the bridge protocol tests (step 1, #489).
2. **State machine with injectable timers.** States `hidden → petit → home` with
   configurable delays and a "hold open" that prevents closing by itself while there is a request for ok.
   It maps directly onto our collapsed, notice (3 s) and open (#503).
3. **Click passes through the panel outside the island.** `ignoresMouseEvents` stays on and only turns off when
   the pointer is inside the island's rectangle. On a screen **without a notch**, the hover area does not
   grow, so it does not steal clicks from the window just below the menu bar (#477).
4. **Mouse reading at an adaptive rate** (60, 20 or 8 times per second, depending on distance)
   and **full stop with the screen off or locked** (`screensDidSleep`, `screenIsLocked`). This
   completes step 5 (#490), which today only talks about battery and reduced motion.
5. **Screen choice persisted by the monitor's UUID** (notch, menu bar screen, follow the
   mouse or a fixed screen), stable across restarts. ADR 0039 only says "external monitor becomes
   a pill"; it lacks saying which screen it stays on with two monitors and with the Mac closed (#477).
6. **Limited approval queue tied to the exact request.** FIFO with at most 5 pending; each
   decision applies only to the request that is waiting. For us: the notch shows the head of the queue and
   returns to the bridge the request's id and version; a decision on an already resolved request is ignored and
   recorded (#504, together with approval order).
7. **Panel level and behavior:** `mainMenuWindow + 3`, `canJoinAllSpaces`, `stationary`,
   `ignoresCycle`. Caution: coucou uses `fullScreenAuxiliary` to **stay** in full screen; ADR 0039
   decided to **disappear** in full screen, so that behavior must not come in.
8. **Thermal state and low power mode** observed (`thermalStateDidChange`,
   `isLowPowerModeEnabled`) to pause animation.

### 3.2 Avoid

1. **Giant files.** `IslandWindowController.swift` has 2,267 lines and `HookServer.swift`
   4,778. In our helper, one file per role (panel, position, states, bridge).
2. **Scope that leaks.** Dictation, meeting recording, music, crypto, pomodoro and email live in the
   same app as the notch. Ours only draws the notch (ADR 0039).
3. **A helper with network and secrets.** coucou keeps keys in the Keychain, talks to CloudKit and to a
   relay. Our helper stays without network, without a session and without a secret; whoever talks to the server is
   Electron.
4. **An approval left hanging.** coucou holds the socket for up to 115 s and then hands back to the
   terminal. In ours, the notch is never the only place of the request: it stays in the app and on the phone.
5. **Their art and name.** Nothing from Mochi, the sounds or the icons (section 1).

### 3.3 A point to measure: WKWebView against native drawing

coucou draws the character in SwiftUI `Canvas` at 60 frames, without a WebView. ADR 0039 chose
`WKWebView` with `broto-pet.js` so as not to maintain two drawings of the Broto. The choice is still good, but
WebKit opens its own processes. Criterion for step 3 (#503): measure memory and CPU with the notch
collapsed and still; if it goes above 80 MB or 1% CPU at rest, freeze the WebView when collapsed
(swap for a static image) before thinking about native drawing.

## 4. Prioritized list

High priority (security and reliability, before new features):

1. Back end: envelope and cleaning of outside content (page, file, API response, command output).
2. Back end: block private addresses, loopback, link-local and metadata in `abrir_pagina`,
   `chamar_api`, MCP over HTTP and browser, with an exception list per workspace.
3. Back end: enforce the monthly ceiling with a reservation before each model call.
4. Back end: message origin (typed, forwarded, outside); only typed teaches or grants.
5. Platform: CI with a check for migrations, boundaries between packages and dependency licenses.
6. Back end: approvals execute in the requested order; decision tied to the request's id and version.

Medium priority:

7. Back end: autonomy brakes (asking is waiting; repeated alert becomes a summary; ceiling on started work).
8. Back end: check and complete the handoff between agents that returns with the result.
9. Back and front end: Drive with trash, who sees and who edits (goes through @designer).
10. Platform: app error report without personal data, tied to `observabilidade.ts`.
11. Back and front end: machine that sleeps and offline-machine notice.
12. Back end: memory with confirmation and usage scoreboard.
13. Front end: polls and choice cards in the conversation (goes through @designer).

Low priority (larger, depend on Enrick's direction):

14. Back and front end: dashboards and widgets.
15. Back and front end: live files (document and spreadsheet first).
16. Back end: Telegram and WhatsApp as a conversation surface.
17. Front end: languages beyond Portuguese.
18. Back end: voice messages with local transcription.
19. Back end: code sessions with a worktree.

Notch (they go as comments on the already open Phase 4 issues): items 3.1.1 in #489; 3.1.2 and 3.3 in
#503; 3.1.3, 3.1.5 and 3.1.7 in #477; 3.1.4 and 3.1.8 in #490; 3.1.6 in #504.
