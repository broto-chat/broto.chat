# 0024. Desktop app: where broto runs, and this computer for the agents

- Status: accepted
- Date: 2026-12-10

## Context

The Mac app from [ADR 0020](0020-app-para-mac.md) only knew how to start the server on the Mac
itself. With the app installed, the person needs more:
- use it for free on their own computer;
- join a server they or the team already run (a VPS);
- install that server;
- one day, join the cloud.

And in any of these cases, let the agents use the computer itself: see the screen and move the
mouse and keyboard, with the system permissions. It also has to run on Windows and Linux.

## Decision

**Welcome first.** The first time, a local page of the app asks where broto runs. It is our own
page: a garden at night, with Brotos floating, made with `<broto-pet>`.
- **This computer**: the app starts the compiled server, on 127.0.0.1 only.
- **On a server**: the address of a server that already exists. The app checks `/api/health`
  (which now says `app: broto.chat`) and finds on its own the ones nearby: on this computer and on
  the Tailscale network.
- **In the cloud**: the same path, on a fixed address. While the cloud is not open, the option
  warns and offers the others.
- **Install on a server**: shows the `instalar.sh` to paste.

The choice is kept in an `app.json` in the app folder and changes through the menu ("Change where
broto runs"). Changing does not delete the data on either side. If the remote server does not
answer on opening, the welcome explains and lets the person try again or switch.

**This computer for the agents.** The machine program (`apps/maquina`) gained the `--computador`
mode: instead of a virtual screen per agent, the real screen.
- **Mac**: `screencapture` for the picture (scaled down to the screen points) and CoreGraphics
  events (through JXA) for the mouse and keyboard. Text goes through the clipboard, which is
  restored afterwards. Scrolling becomes keyboard arrows, because the scroll event does not go through JXA.
- **Windows**: PowerShell with System.Drawing and user32.
- **Linux**: X11 with xdotool and ImageMagick.

One agent at a time uses the mouse and keyboard. Each action comes out as an `@uso` line, which
the app shows (menu bar, section, activity) together with "Stop the agents on this computer".
Commands run in the agent's folder, but with the person's HOME: their git and Claude Code logins
stay valid. The browser, by contrast, opens with the agent's profile, in its folder: the logins
are the agent's, never the person's, and the profile stays when the browser closes. A browser
that does not respond is closed and reopened with the same profile. The person's computer has no
live screen or thumbnail, and their downloads are out of the agents' reach.

To release the computer, the broto page creates a "connected" machine in the workspace (which
requires `maquinas.gerenciar`) and hands the token to the app through the bridge. The app stores
the token encrypted by the system (Keychain, DPAPI, libsecret) and starts one machine process for
each released workspace. This applies to the local server and to remote servers.

**The "This computer" section** (Settings, only inside the app) has these parts:
- **Overview**: the permissions, who uses the computer and "always ready".
  - On Mac, the permissions are Screen Recording, Accessibility, Full Disk Access,
    Notifications and Microphone: the button asks the system and, if the person already denied,
    opens System Settings at the right place.
  - On Linux, the X11 session and the tools, with the command to install them.
  - On Windows there is no permission to ask for.
- **Folders and tools**: the app folders and the programs the terminal PATH has.
- **Server here**: this computer's server, who can reach it and the copies.
- **Activity**: what the app and the agents did on this computer.
- **The app**: the version, the update and where broto runs.

**Reach.** The server here listens only on 127.0.0.1. To get in from outside there are two paths:
- **Tailscale**: `tailscale serve` with HTTPS, without opening ports;
- **an address of the person's**: a tunnel that already leads to the port.

`PUBLIC_URL` follows along, so links and login work.

**Always ready.**
- Open at login (on Linux, through autostart).
- Database copy every night: `VACUUM INTO`, consistent with the agents working, through a route
  that only the app opens with an `APP_TOKEN` per run. The 14 newest are kept, and one copy also
  goes to a chosen folder. Restoring keeps the previous database.
- Do not sleep while a run or an agent is using the computer.
- Overnight update from GitHub releases:
  - the SHA-256 is checked;
  - the new app swaps places with the previous one, which stays alongside;
  - two openings without confirming and the app rolls back to the previous version on its own.
  - On Windows, a script swaps the folder while the app is closed.

**Windows and Linux.** The same packager builds all three systems from any of them:
- the server and the machine are compiled for the target;
- the Electron of each system;
- a zip with the app folder.

The `lançamento` workflow, on each tag, publishes:
- the apps (Mac arm64 and x64, Windows, Linux);
- the server for VPS (x64 and arm64);
- the `SHA256SUMS`.

**Server for VPS without Bun.** The root `instalar.sh`:
- downloads the compiled server and machine;
- checks the SHA-256;
- creates a service user and a systemd service;
- installs the agents' screen (Xtigervnc, browser) for the "on this server" machines, which now
  start through the compiled program (`MAQUINA_BIN`);
- leaves entry through `--tailscale` or `--dominio` (Caddy handles HTTPS);
- shows the address at the end.

The old `scripts/instalar-vps.sh` became a shortcut to it.

## Consequences

- One app for the three systems, serving both those who run everything on their own computer and
  those who use the team server. In both cases, the computer can become the agents' machine.
- Moving the real screen is powerful. So:
  - each agent's autonomy still applies (ask for approval before acting);
  - the person sees who is using the computer;
  - stopping everything is one click;
  - nothing happens without the system permissions.
- Without Apple signing, macOS may ask for the permissions again after each update (the ad-hoc
  signature changes with each version). Signing with a Developer ID solves it, once there is the account.
- On Windows, the .exe icon only goes in when the package is built on Windows itself (rcedit
  needs wine outside it).
- Watching the live screen stays only on the virtual screens (VNC). On the person's computer, the
  agents work from pictures.
- The broto.chat cloud shows up as an option, but does not exist yet.
