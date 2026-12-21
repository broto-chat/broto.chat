# 0152. Switching servers from the app login

- Status: accepted
- Date: 2026-12-17

## Context

The desktop app ([ADR 0024](0024-app-de-computador-modos-e-este-computador.md)) runs broto
on this computer or connects to an outside server. To switch, the person used "Change where broto
runs", which closes the window and goes back to the welcome screen. Someone who alternates between their own computer and the team
VPS does this all the time and just wants to sign out, pick the place and sign in with their login.

## Decision

**On the login, a "where" line.** Inside the app, the sign-in card shows where the login will go
(This computer or the server address) and a "Change". It opens the list: this computer, the outside
servers already used and a field for another address. Picking one switches right away: the window
loads the login of the other side, and each side has its own accounts.

**In the menu bar, "Go to".** The same list, to switch without being on the login and for when the
outside server does not have the new screen yet.

**The app remembers the servers.** `app.json` gets `servidores`: the 6 most recent, the current one
first. Someone who was already on an outside server sees it in the list without doing anything.

**The switch.** The new address goes through `/api/health` (`app: broto.chat`) before changing.
Going outside, the server on this computer shuts down, as in the switch from the welcome screen; coming back,
it starts again with the same data. If the other side does not start, the app goes back to where it was and the
login shows the error. Saved machines reconnect after each switch.

## Consequences

- Switching does not delete data on either side nor sign out of the account on the other side: the cookie belongs to each
  address, so going back may already land signed in.
- The line only appears on a login served by a version that has it; old servers keep the
  "Go to" in the menu bar.
- The switch request comes from the current server's page, through the bridge. An outside server can send the
  app to another address, but only one that answers as broto.chat, and the person sees the
  address in the window.
