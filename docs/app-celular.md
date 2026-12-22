# Phone app

broto's native app lives in `apps/mobile` (Expo and expo-router). The decision is in ADR 0112.

## Run

```bash
bun install
cd apps/mobile
bunx expo start          # opens in Expo Go or in a development build
bunx expo start --web    # the same interface in the browser, for a quick look
```

To sign in: on the computer, Settings › Your account › Pair phone shows a QR. In the app, scan the QR with the camera or paste the link. The server must be at an address the phone can reach (https, or http on the home network).

## Sign-in and the session

- The QR carries the broto address and a single-use ticket in the fragment (`https://broto.exemplo.com/parear#bilhete=pc_...`). The app splits the two and exchanges the ticket for the app session, which goes in the header of every request.
- http is only valid at home: `localhost`, `127.0.0.1`, `.local` names and the 10, 192.168 and 172.16 to 172.31 networks (to test the Mac's server). A rejected link says why: an address without HTTPS outside home (VPS without a domain), the broto address pasted in place of the link, or an expired QR.
- The session lives in the device's vault (Keychain on iPhone, Keystore on Android); only in the browser does it go to `localStorage`.
- On opening, the app restores the saved session. Without network, the session stays and the screen shows what it can; live notices try again. If the server rejects the session (401) or the account no longer has a person, the app signs out and deletes the session.
- Proofs in `src/lib/link.test.ts` and `src/lib/sessao.test.ts`.

## Live

- Server notices arrive through the same stream as the web, with the session in the header. If it drops, it comes back by itself, waiting 1 s and doubling up to 30 s; on return, it rereads the panel, because what happened while it was out does not come again. A notice that is not JSON changes nothing.
- In the conversation, only what arrives after opening is animated; the history appears at once. The Inbox rereads when a request arrives or is decided elsewhere.
- The agent's computer screen is watch-only: a new photo every two seconds.

## Design

Screens use only the kit in `src/ui` (ADR 0114 and 0115): `Texto` with the system scale, the rhythm of `ritmo.ts`, `TituloGrande` and `BarraDoTitulo`, `LinhaDeConversa`, `RostoComSelo`, `BotaoRedondo`, `Vidro`, `Pressionavel`, `Secao` and `LinhaAgrupada`, `Botao`, `Vazio` and `EsqueletoDeLista`. A loose size or spacing number on a screen is a sign a piece is missing from the kit.

## Tests

`bun test apps/mobile` runs the pure parts (QR link, notices in state). `bun run typecheck` includes the app.

## What it already has

- Sign in by QR, with the session in the device's vault.
- Conversations, with unread and what arrived last.
- The chat with each agent or channel, live.
- Inbox: what needs you, with Reject and Approve in the list (hold for what cannot be undone), and the news.
- Phone notices: requests for ok, mentions, failures and deliveries, with a tap that opens the conversation or the Inbox.
- Agents: the team with each one's state, the profile with recent jobs, chat and watching the computer screen.
- Tasks: the board as a list (to review, doing, to do, done), with plan, proofs and comments; approve the review and ask the agent to start.
- Settings: who signed in, the team and signing out of this phone.
- Each agent's Broto the same as on the desktop: color, expression, hat, reactions to notices and typing, idle gestures, touch and petting.

## Broto

The drawing is the same engine as the mascot repository, copied into `packages/mascote` (ADR 0116). If the mascot changed, bring the copy and check it:

```bash
bun scripts/traz-mascote.ts ../broto-chat-mascot
bun scripts/confere-mascote.ts ../broto-chat-mascot --sem-build
```

Without the folder, both use `MASCOT_DIR`; `confere-mascote` with neither a folder nor `MASCOT_DIR` clones the mascot repository (needs network). `traz-mascote` replaces the whole folder with the mascot's non-test `src/motor/*.ts`. `--sem-build` skips the `broto-pet.js` check, which needs pnpm.

`ui/Broto.tsx` draws the frames with react-native-svg; `BrotoDoAgente` carries the agent's look. Reactions come from `lib/brotoVivo.ts`, with the same behavior as the web (`@broto/mascote/comportamento`).

- Three taps within 1 s on an agent's Broto and it gets angry (humorously), as on the web.
- The first large (40 or more) interactive Broto of the session looks around the room when opened.
- A sleeping agent that the person wakes by writing keeps its eyes open while they type and for 15 s more, and goes back to sleep by itself.
- When someone does something, up to two Brotos of other agents on screen take a peek.
- The same Broto in several places: each registers itself with the agent's reactor and scheduler.

## Notices

The notice needs the EAS project: run `bunx eas init` inside `apps/mobile` once (it creates the project and records the `projectId`). Without it, the app works without notices.

## Stores

Publishing requires the Apple developer account (App Store) and the Google Play one. The identifiers are `chat.broto.app` on both.
