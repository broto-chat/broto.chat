# 0020. Mac app: Electron around the compiled server

- Status: accepted
- Date: 2026-12-10

## Context

broto.chat is local first (ADR 0004), but until now it asked for a terminal: `bun` installed and
`broto iniciar`. Mac users want an app: a Dock icon, opening at login, agents working with the
window closed.

## Decision

**The server ships compiled.** `bun build --compile --target=bun-darwin-arm64` generates a single
executable (Bun, server, engine and SQLite). The Mac does not need Bun, and packaging works from
any system, including Linux in CI.

**Electron around it, without changing the interface.** The main process:
- starts the server on a fixed port (47821, or another free one) and waits for `/api/health`;
- restarts the server if it crashes, up to 5 times in a row;
- opens the same web interface in a window with an integrated title bar;
- closes the window without stopping anything: broto stays in the menu bar, with open, open in
  the browser, open at Mac login, data folder, log and quit;
- uses the PATH of the person's terminal (apps opened from Finder get a minimal PATH), so Claude
  Code, git and Ollama work;
- keeps the master secret in the Keychain (`safeStorage`), not in a loose file;
- opens outside links in the browser, allows microphone and notifications only for the broto page
  and shows on the Dock the same "needs you" number as the screen.

The page only gets a minimal bridge (`brotoApp`: platform and Dock number), without Node, with
context isolation and sandbox.

**Tauri was left out** because it only compiles on the Mac itself and would use the system's
WebKit, with behavior differences from the Chromium the interface is already tested on. Electron
weighs more (about 160 MB zipped), but it packages from anywhere and runs the same.

**Signing.** For now, ad-hoc on the Mac itself (`codesign --sign -`). Signing with a Developer ID
and notarization come when there is an Apple developer account; with them come automatic updates
and the end of the Gatekeeper warning. With no signature at all, macOS on Apple Silicon will not
even open the app; ad-hoc is enough to run. The zip keeps the symbolic links of Electron's
frameworks (`ditto` on the Mac, `zip -y` elsewhere): without them the app does not open.

## Consequences

- One zip, drag to Applications, open. Data lives in
  `~/Library/Application Support/broto.chat`.
- The same process serves Windows and Linux later: the `--compile` target and the packager change.
- The agents' machine on the Mac is still the working folder; controlling the Mac screen is
  another step.

Update: the modes (this computer, a server, cloud), Windows and Linux, and the person's computer
as the agents' machine are in [ADR 0024](0024-app-de-computador-modos-e-este-computador.md).
