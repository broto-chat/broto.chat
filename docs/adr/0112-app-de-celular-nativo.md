# 0112. Native mobile app

Date: 2026-12-16 · Status: accepted

## Context

On the phone, Broto was the installable web app (PWA): notifications by Web Push (ADR 0073) and sign-in by QR with a 30-day cookie session (#481). It works, but falls behind a real app on things that weigh in the daily life of someone following agents from their phone: reliable notifications on iPhone, a camera for the QR inside the app, sharing from another app to an agent, recording voice, native gestures and lists, and being in the store.

## Decision

- A native app in `apps/mobile`, with Expo (SDK 58) and expo-router, in the same monorepo. It only imports `packages/tipos` and `packages/tokens`, like the web, and talks to the server only through the API.
- Sign-in through the same QR in Settings > Mobile. The app reads the QR with the camera (or the pasted link), separates the Broto address from the ticket, and calls `/api/conta/parear-celular/entrar` with `app: true`. The server responds with a `brs_...` session in the body, no cookie; the app stores it in the device vault (Keychain, Keystore) and sends `Authorization: Bearer brs_...` on every request.
- The app session is an ordinary session (browser type, 30 days), named "Broto app: <device>", so it shows up and is closed in Account like the others, and signing out in the app deletes only it.
- Live updates use the same notice stream as the web (`/eventos`), read with an SSE client that accepts a header; after a dropped connection comes back, the app rereads the panel.
- http only for home addresses (the device itself and the local network); otherwise, https only.
- Colors only from the tokens; the contract's color, dash and console rules now apply to `apps/mobile/src`.
- The first version comes in parts: sign-in, conversations and the live chat; then Inbox and approvals with native notifications, agents and tasks, share and voice, and the test build.

## Consequences

- With no cookie in the app, the app's request does not depend on CORS or a third-party cookie; CSRF protection remains the JSON body.
- Publishing to the stores requires Apple and Google developer accounts; until then, Android installs a test APK.
- More dependencies (Expo, React Native and the SSE client), all with a compatible license.

## Only the latest QR is valid (2026-12-19)

Each pairing QR is valid for 2 minutes, once only, and delivers a 30-day session. Generating a new QR
cancels the previous ones for the same person: an old QR left in a screenshot or in view on the
screen no longer signs into the account. Before, up to 5 were valid together. The only cost is that,
with pairing open in two tabs, the most recent tab's QR is the valid one.
