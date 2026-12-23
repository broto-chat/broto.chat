# Mac helpers: the notch and the sound

The package has two programs: `broto-notch`, the notch (below), and `broto-som`, the system sound
of meetings (ADR 0149). `broto-som` is started by the app only during a meeting: it captures the
Mac audio through a CoreAudio tap, redoes the capture when the output, the format or the Mac audio
change, and sends 16 kHz PCM on stdout. The rules (when to redo, headphones or not, the bridge)
live in `Sources/SomPonte`, testable without sound.

## The notch

The broto in the Mac notch (ADR 0039). A small Swift program that the app starts and stops; it
only draws the notch. It does not talk to the server, keeps no session or secret, opens no network.

The "Broto in the notch" setting (Settings › This computer) turns the helper on and off: it is on
by default only on a Mac with a notch (`broto-notch --tem-notch` answers 1 or 0), and turning it
off ends the process.

## Motion

`Sources/NotchPonte/Movimento.swift` decides how much the Broto moves; the panel and the WKWebView
only apply `Ajudante.movimentoAtual` and listen to `aoMudarMovimento`:

- low power mode, or on battery at 20% or less: still;
- reduced motion (Mac accessibility): still;
- collapsed: 4 frames per second; notice and open: full animation.

The panel reports the view with `mudaVista`.

On the page (`web/notch.js` and `web/notch.css`, ADR 0105): the island grows with a spring and
shrinks directly, the content changes in layers and the Brotos are actors that slide between views,
without remounting on each scene. Reduced motion and low power mode turn all of this off. Power and
reduced motion come from `Sistema.swift` (system notifications and a check every 30 s).

Step 2 of 6: the bridge and the panel in the right place, still without the broto (step 3).

## Panel

- Borderless `NSPanel` that does not steal focus (`.nonactivatingPanel`, never key or main), at the
  menu bar level + 3, in all spaces, out of Exposé and ⌘Tab.
- No `fullScreenAuxiliary`: the panel does not enter the space of a full-screen app. Also, it
  disappears when a window of another app covers the whole screen, menu bar included (presentation,
  game), and comes back when it leaves. It reads only layer, owner and frame of the windows, which
  do not need the screen recording permission.
- With a notch: measures the notch by the gap between `auxiliaryTopLeftArea` and
  `auxiliaryTopRightArea`, at the height of `safeAreaInsets.top`. The island is the notch with a
  44 pt ear on each side: the right-hand agent on the left and the "needs you" number on the right,
  in gold (ADR 0123). Panel at the maximum open size, 660 × 340. The open one is 660 wide and the
  height of the strip + 4 + the card (200 on the "needs you" tab, 270 in the chat) + 10. The notice
  is 440 wide and 52 pt below the strip: the sentence sits below the notch, never behind it. Without
  the auxiliary areas measured, a 184 pt notch, centered.
- Without a notch (Mac without a notch, external monitor): a centered pill inside the menu bar.
- Screen: the one the person chose by the monitor UUID (the setting comes in step 5), otherwise the
  one with a notch, otherwise the menu bar one. With the Mac closed, it goes to the menu bar one.
- Redone on each system notice (screens, space, active app, app that quits, wake), with a second
  check right after, because the window list changes a moment after the notice. No fixed clock:
  idle, it costs nothing.
- Outside the island the click passes through (`ignoresMouseEvents`); only with the pointer inside
  it does the panel receive the click. Without a notch, the mouse area is just the pill.

The calculations live in `Sources/NotchTela` (no AppKit, with tests for each case); the panel in
`Sources/broto-notch/Painel.swift` only reads the `NSScreen` and applies.

## Bridge

Child process with stdin/stdout, one JSON per line, with the version first: `{"v":1,"tipo":...}`.

- App → helper: `estado` (the team and the "needs you" number), `braco` (name, color and how many
  are working), `pedidos` (text, risk, `tipo`: approval, question with `opcoes` or open, and the
  color of who asks), `execucoes` (current step), `reacao` (the notice, always in the right-hand
  agent's voice), `decisao` (what the server did with an allow, deny or answer: `feita`, `mudou` or
  `erro`), `fala` (the quick chat, ADR 0049), `esquecer` (the right-hand agent changed: the chat on
  screen goes away), `prefs` and `encerrar`.
- `prefs` carries the Broto preferences and, optionally, `idioma` (`'en' | 'pt-BR' | 'es'`, English
  when absent). The helper and the page use it to pick the en or pt-BR texts. The `broto-som`
  helper receives the same optional `idioma` on its `comeca` request line.
- Helper → app: `pronto` (the versions it speaks, right on opening), `permitir`, `recusar` and
  `abrir` with the request id, `responder` with the id and the option, `falar` with the text for
  the right-hand agent and `erro` when it refuses a line.
- Each request carries its `versao` (#533). Allow and deny return the version on screen; if it is
  no longer the current one, the app does not decide and sends the list again. If the server
  answers 409, the app reloads the requests (#557).
- Unknown version: the helper answers `erro` with `versao_desconhecida` and the version received;
  the app logs it and carries on.
- High risk is not approved in the notch: allow becomes open the app (on both sides). For the
  notch, high is what the server marked as high, an action that does not come back, everything in
  the vault, a terminal command and a request without a version
  (`apps/desktop/src/principal/notch/notchServidor.ts`). The card carries only the title, never the
  arguments.

## Approve in the notch (step 4, #504)

- The app calls the server like any approval, with `onde: 'notch'` and the version seen: the trail
  records where the person decided.
- One decision per request until the answer: after the first click, allow and deny for that request
  stay off (`podeDecidir`) until `decisao` arrives.
- `mudou` (409): the card says "The request changed." and the new list arrives right after. `erro`
  (session, permission, network): the card shows the short error and the app opens on the request.
  The notch never hangs.
- Decide only by click in the notch or by key with the panel in focus (`Origem`). A key typed in
  another app (global shortcut, Esc) never allows, denies or closes a request.
- A pending request holds the notch open (`seguraAberto`). The notice opens the panel without taking
  focus (`orderFrontRegardless`, no `makeKey`): the keyboard only counts after a click on the notch
  or the shortcut. The panel (steps 2 and 3) follows these rules reading the `Ajudante` state.
- If the helper dies, the app restarts it up to 3 times in a row (1 s, 2 s, 4 s) and gives up
  silently.

The protocol is in `packages/tipos/src/notch.ts` and in `Sources/NotchPonte/Protocolo.swift`. The
examples in `protocolo/v1.json` hold for both: if you change the protocol, change the examples and
the version.

## Commands (on the Mac)

```sh
swift build          # .build/debug/broto-notch
swift test           # protocol, helper state and position on each screen
bun test apps/desktop/src/principal/notch/notch.test.ts   # from the root: the bridge, and with the binary if it exists
```

## The Broto in the panel (step 3)

The panel has a `WKWebView` that opens only files from the `notch-web` folder, next to the binary
(in the app, `Contents/Resources/notch-web`): the page (`web/`), the tokens, `broto-pet.js` and the
hats. The folder is served on the page's own scheme (`broto-notch:`), because `fetch` does not read
`file:` there; the 3D hat drawer is not served, so hats use the mascot's flat views. No network: the
CSP starts at `default-src 'none'` and navigation outside the folder is cancelled.

- **Scene:** `cenaJSON` (in `NotchPonte`) gathers the helper state in one line of JSON; the page
  only draws. A high-risk request comes without Allow, only "Open in the app".
- **Views:** collapsed (the right-hand agent and the "needs you"), notice (3 s after a reaction) and
  open (mouse over the notch), with two tabs: "needs you" (one request at a time, the queue on the
  right and, when empty, the field to ask for something) and the chat. Open beats notice; a new
  reaction postpones the end of the notice. While typing or waiting for an answer, the notch does
  not collapse by itself.
- **Motion:** still, few frames or full, as in `Movimento.swift`.
- **Clicks and keys:** allow, deny, answer and open go back through the bridge, as in step 4. With
  the panel in focus: 1 to 6 on questions, Y and N on approvals, Enter to open and Esc to close.
- **Keyboard:** the panel only becomes key while the person is in the text field; on leaving, focus
  goes back to the previous app.

To see it by hand: `bun apps/desktop/scripts/notchWeb.ts /tmp/notch-web` and
`swift run broto-notch --web /tmp/notch-web`, pasting lines from `protocolo/v1.json` into stdin.
