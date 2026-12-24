# 0039. Mac notch: native Swift helper and macos job on release

- Status: accepted (OK from Enrick on 2026-12-11)
- Date: 2026-12-11

## Context

Broto (the little creature on the page, `broto-pet.js`) lives inside the app window. We want it
to also show up in the Mac notch, the black strip at the top of the screen, to flag "needs you" without
opening the window. Electron cannot do this: it does not place a window above the menu bar
([Electron issue 42104](https://github.com/electron/electron/issues/42104)). This requires a native
AppKit window.

## Decision

**A native Swift helper, in `apps/desktop/notch`,** that Electron starts and stops. It only
draws the notch. Everything else stays in the app and on the server (ADR 0020 and 0024).

**Window.**
- A borderless `NSPanel` that does not steal focus (`.nonactivatingPanel`), above the menu bar.
- Position by `NSScreen.safeAreaInsets` and `auxiliaryTopLeftArea` / `auxiliaryTopRightArea`
  (macOS 12+), redone when the screen changes: the helper measures the real notch and fits the pill to it.
- On a Mac without a notch (and on an external monitor), it becomes a pill centered at the top of the screen.
- It hides when an app is full screen, and comes back when it exits.

**States.**
- *Collapsed:* the team's Broto on each side of the notch (working, waiting for the ok, sleeping) and the
  "needs you" count. Quiet: frozen or at a few frames.
- *Alert:* when an ok request, delivery or failure arrives, the notch grows for 3 s with the agent's Broto
  and a line of text.
- *Open* (mouse over the notch or shortcut): ok requests with Allow and Refuse, runs in
  progress with the current step and the last delivery. A click takes you to the app.

**Content.** Broto runs in a `WKWebView` with `broto-pet.js` and the hats packaged inside
the helper, **with no network**: no page or server is loaded. The folder is served on a scheme of
its own, since `fetch` does not read `file:` in WKWebView. Hats use the mascot's flat views: WebKit
puts the 3D canvas out of place.

**Library.** DynamicNotchKit (MIT license) may be used, citing the license. Apps with GPL or
non-commercial use serve only as experience references: none of their code ("our own code"
principle).

**Bridge with Electron.** Child process over stdin/stdout, **one JSON per line, with a version
field** (`{"v":1,"tipo":...}`). A message with an unknown version is ignored and logged.
- The helper **does not talk to the server and keeps no session or secret**. Electron holds the session
  and sends the helper only what to show (Broto state, short text, buttons).
- Approving in the notch returns the event to Electron, which calls the server like any approval,
  with `onde: 'notch'` in the trail (everything leaves a trail). The card shows the same text and the same
  risk as the app.
- **High-risk actions cannot be approved in the notch:** the button becomes "open the app".
- If the helper crashes, Electron restarts it, up to 3 times in a row; after that it gives up and leaves the app
  working without the notch. The count resets to zero when the helper stays up for 60 seconds without
  crashing, and also when the app is reopened or the notch is turned back on in settings. Each restart
  waits a bit longer than the previous one (1 s, 2 s, 4 s).
- Mac only; Windows and Linux do not load the helper.

**Configuration and savings.**
- Setting in Settings › This computer › "Broto in the notch". On by default only on Macs with a
  notch; off on the others. Turning it off stops and removes the helper.
- It respects `prefers-reduced-motion` and stops all animation when the Mac is on low battery or in
  low power mode.

**Packaging and release (changes ADR 0020).** Swift only compiles on a Mac. Today, in
`lancamento.yml`, the `servidor-e-pc` job (Linux) packages only the server, Linux and Windows. The Mac
zip already comes from the `mac` job (`macos-latest`, `continue-on-error`, `PLATAFORMA=mac`), and
`publica-mac` publishes it afterwards, if the job succeeded. It becomes:
- **the helper is compiled in the `mac` job itself**, before packaging, and not in a new job.
  So there is no artifact between jobs and no new `needs`: `publica-mac` still depends only on
  `[publica, mac]` and only runs if `mac` succeeded, now with the helper inside the zip;
- **universal binary:** `swift build -c release --arch arm64 --arch x86_64` produces a single
  binary with both architectures, instead of a separate cross build for x64 on the arm64 runner.
  The step checks with `lipo -archs` (it must list `x86_64 arm64`) and fails if one is missing. Both
  Mac zips (arm64 and x64) carry the same universal binary;
- `empacota.ts` puts the binary in `Contents/Resources`;
- **signing, from the inside out**, so Gatekeeper does not complain: first the helper, then
  the app that contains it, each with `codesign --force --options runtime`. `--deep` is not used
  to sign (Apple discourages it and it hides errors): each piece is signed in order. At the
  end, `codesign --verify --strict --deep` and `spctl --assess` check the package. The identity is
  the same as the app's (ad-hoc today; Developer ID and notarization when there is an account, as in ADR 0020,
  and then the helper goes into notarization). The hardened runtime applies to both;
- **entitlements only for what needs them:** the Electron executable, its helpers and the Bun binaries
  (server and machine) get the app's, because they need JIT. Libraries, frameworks and
  the notch helper are signed with none: less power, less risk. The signing order is
  deepest to shallowest, with ties in alphabetical order, so the output is always the same;
- if the `mac` job fails (including the helper build), the release goes out without the Mac zip,
  as it already does today.

## Consequences

- The notch is optional: without the helper, the app is the same as before.
- A second language (Swift) in the repository, but small and isolated, with a versioned bridge.
- The `mac` job gets a little longer (it compiles the Swift), in macOS minutes, which cost more.
- One more piece to sign: if the signing is ad-hoc, Gatekeeper warns just like for the app.

## Discarded alternatives

- **Electron window over the menu bar:** does not work (issue 42104).
- **Native Node module (N-API):** ties Electron to the Node version and the ABI; the separate
  process isolates failures and crashes.
- **Tauri / whole app in Swift:** already discarded in ADR 0020.
- **Separate macos job that delivers the helper as an artifact:** it would need a new `needs` and downloading the
  artifact in `mac`, with no gain, since `mac` also runs on macOS.

## Implementation steps (separate issues)

1. Swift skeleton + versioned JSON bridge with protocol tests.
2. Panel, position by NSScreen (with notch, without notch and external monitor) and full screen.
3. WKWebView with the packaged `broto-pet.js` and the collapsed, alert and open states.
4. Approve in the notch with `onde: 'notch'` and the risk rule.
5. "Broto in the notch" setting (default per Mac), battery saving and reduced motion.
6. Universal build and ordered signing in the `mac` job of `lancamento.yml`.

## The bridge in detail (December 2026)

What the protocol guarantees, checked by the examples in `apps/desktop/notch/protocolo/v1.json`, which
TypeScript (`packages/tipos/src/notch.ts`, pure functions, no Bun or Node) and Swift
(`apps/desktop/notch/Sources/NotchPonte`) read in the tests so they do not diverge.

- **Distrustful reading.** A line above 64 KiB is dropped without reading. The version is checked before
  any field. An extra field drops the whole message, so nothing slips through. Text is a single
  line, with no control characters (line break, tab, terminal escape), and the length counts UTF-16
  units on both sides. The colors the notch accepts are the same as Broto's (`CORES_BROTO`).
- **The helper only sees the outcome.** From the decision on a request only `feita`, `mudou` (409: the
  request changed or was already decided elsewhere) or `erro` (session, permission, network; the app opens on the
  request) comes back. The server's message never goes to the helper. In the conversation with the right hand, the text only
  comes with `respondeu` (cut at 600; the full reply stays in the app); `enviando`, `recusada`
  (looked like a secret and did not go out) and `erro` come without text. What the person writes leaves with no destination: the
  app decides where it goes.
- **Requests.** Each request carries the version the notch shows (up to 64 characters, what the server
  accepts). Allow and refuse send it back, and the server refuses (409) a decision on an old version.
  The type is `aprovacao` (the default), `pergunta` (only it has options, always 1 to 6, and the answer is the
  index) or `abrir` (review, proposal, poll: only resolved in the app).
- **App only.** High risk, an action that cannot be undone, anything from the vault (`cofre_*`) and `rodar_comando` cannot be
  approved in the notch, whatever risk the request carried (`aprovaSoNoApp`). The desktop app
  shows "open the app" in place of Allow, and the server refuses with 403. Refusing works from anywhere.
- **Meeting.** The notch shows the state (`gravando`; `terminando`, with the last chunks turning into
  text; `escrevendo`, with the AI writing the notes), the time (up to one day), the volume from 0 to 10 and the
  last three lines spoken. The audio and the full text stay in the app. The invitation to record comes from the calendar or
  from a call the Mac noticed (the microphone in use by another app) and stays until the person records or
  dismisses it. The helper says which apps use the microphone (excluding Broto itself), and the app decides whether it is
  a call.
- **The rest.** Broto's preferences (`prefs`) come from the server and the notch only obeys. `esquecer`
  arrives when the right hand changes (another workspace or another agent). `telas` says on which screens the
  notch appears (null: on all).
