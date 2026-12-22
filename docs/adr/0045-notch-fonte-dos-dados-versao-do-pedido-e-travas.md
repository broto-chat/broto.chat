# 0045. Notch: where the data comes from, decision tied to the request version, locks and tray

- Status: proposed
- Date: 2026-12-12
- Task: #633 (decisions from section 7 of study #595). Complements ADR 0039 and precedes 0049.

## Context

ADR 0039 defined the Swift helper and the bridge of one JSON line per message, with `v: 1`. Four decisions
were missing that the code and the Phase 4 issues already assume: who feeds the notch, what
happens when the person decides on a request that changed, what prevents an accidental click and what Windows and
Linux use in place of the notch.

## Decision

### 1. The data source is the Electron main process (#628, #630)

- The main process subscribes to `GET /api/w/:ws/eventos` with **the session the app already has**, takes the
  initial snapshot (`/aprovacoes`, `/execucoes`) and translates everything into bridge messages (`estado`, `pedidos`,
  `execucoes`, `reacao`). The helper **does not talk to the server, and holds no session or token**, as in 0039.
- The subscription resumes where it stopped: the server sends `id` in each event and accepts `Last-Event-ID` (#628).
  If the server cannot resume, it warns with `event: recarregar` and the main process redoes the snapshot.
- Updates reach the helper batched, at most one every 250 ms, and `execucoes` carries only the three
  most recent agents.
- **No new channel in the preload:** the notch is not an app screen and asks nothing of the renderer.
- What each person sees in the notch follows the same visibility rule as the app's SSE (#593): whoever cannot
  read the conversation does not receive the request.

### 2. The decision is tied to the request version, inside v1 (#557, PR #261)

Each request carries `id` and `versao` (a digest of what will be executed). Allow and Deny return both.
If the request changed after the notch drew it, the server answers 409, Electron reloads the snapshot and
the notch shows the new request. The request version already entered **`v: 1`** through PR #261, because helper and
app ship in the same package: **there is no bridge v2**. Only a change that breaks the format of an existing message
calls for `v: 2`, with its own ADR.

### 3. Locks against accidental clicks and locked screen (#631)

- A high-risk request is not approved in the notch: the button becomes "open the app" (already in 0039).
- With the screen locked or the Mac on screen saver, the notch does not accept Allow.
- After the notch opens under the mouse, the buttons only respond after a short moment, so that moving the
  mouse across does not approve anything. Deny has no wait.
- Every decision made in the notch records `onde: 'notch'` in the trail (#627), like those from other screens.

### 4. Windows and Linux: tray, not notch (#632)

The notch is Mac only. On Windows and Linux, the same state (how many ask for you, any working) appears
in the system tray icon, with the menu "Open broto". Decision and approve buttons stay in the app.

### 5. What stays out

- **Phone:** out until Enrick decides. Nothing here assumes a phone screen.
- **Approving a high-risk request in the notch:** stays out.

## Consequences

- There is a single owner of the session (Electron) and a single data path to the notch, easy to audit.
- The server needs to keep the event `id` and the resume window (small memory cost).
- The version check avoids approving something different from what was read, at the cost of a rare 409 that the
  screen resolves on its own.

## Discarded alternatives

- **Helper talking directly to the server:** duplicates the session and opens another attack surface.
- **Bridge v2 just for the request version:** not needed; the field entered v1 and both sides ship together.
- **New preload channel to feed the notch:** widens the renderer surface without need.
