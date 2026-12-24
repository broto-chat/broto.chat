# broto.chat for Mac, Windows and Linux

The first time, the welcome screen asks where broto runs:

- **On this computer**: the app starts the server here (free, no cloud account; the data stays on
  this computer).
- **On a server**: one you or your team already run, by address. The app finds a broto.chat on its
  own, running on this computer or on your Tailscale network.
- **On the broto.chat cloud**: not open yet; the option says so and offers the others.
- **Install on a server or VPS**: shows the command (`instalar.sh`) to paste on the server.

Closing the window does not stop the agents: broto stays in the menu bar (Mac) or the tray (Windows
and Linux). To really quit, use "Quit broto.chat".

## This computer

In Settings › This computer (app only):

- **System permissions** (Mac): Screen Recording and Accessibility so the agents can see the screen
  and use the mouse and keyboard; Full Disk Access; Notifications; Microphone. On Linux, an X11
  session with xdotool and ImageMagick. On Windows there is no permission to ask for.
- **Who uses this computer**: opens the computer to the agents of a workspace (it becomes a
  "connected" machine of that workspace). One agent at a time on the mouse and keyboard; the menu
  bar shows who is using it and has "Stop the agents on this computer".
- **Reach it from anywhere** (this-computer mode): only here, through Tailscale (HTTPS, no open
  ports) or through an address of your own (a tunnel that leads to the server port).
- **Backups**: every night at the chosen time, the 14 newest, one copy also in another folder
  (iCloud Drive, OneDrive…), back up now and restore.
- **Always ready**: open at login, stay awake while the agents work, update itself overnight (and
  go back to the previous version if the new one does not open). The app checks for a new version
  every 6 hours, notifies once per version and shows a banner at the top with **Update now**.
- **Broto in the notch** and **Notch screens** (see below).
- **Folders and tools**, **Activity** and **The app** (version, update, change where it runs).

The data lives in the app folder (`~/Library/Application Support/broto.chat` on Mac,
`%APPDATA%\broto.chat` on Windows, `~/.config/broto.chat` on Linux). The secret that encrypts keys
and passwords lives in the system vault (Keychain, DPAPI, libsecret) when the app has an Apple
signature. In today's ad-hoc app (no Team ID), the Keychain would ask for approval on every rebuild
and the server would hang waiting; so the secret lives in the `segredo` file (0600) in the data
folder. On the first launch after the change, the old Keychain secret is migrated (one last
approval prompt) and the `segredo.keychain` file becomes `segredo.keychain.migrado`. If that read fails, the server does not start and no new
secret is created. The tokens of this computer's connections follow the same rule and stay in
`app.json` (0600).

## Notch

The main agent's Broto (the right-hand agent) sits at the top of the screen: in the Mac notch, in a
pill on a Mac without a notch and in a floating island on Windows (ADRs 0123, 0124 and 0126).

- **Closed:** the Broto and how many agents are working. News becomes a short notice from it, at
  most one every 45 seconds, with the most important first.
- **Opens** with the mouse resting on it for a moment (passing over does not open it) or with a
  click. Collapses when the mouse leaves; only text typed in the field holds it open.
- **Needs you:** approvals, questions with options and the rest of the inbox, answered right there.
- **Chat:** write to the right-hand agent; the reply comes back in the notch. If the AI fails (usage
  limit, account out of credit), the reason shows up right away.
- **Follows the workspace** open in the app window.
- **Settings › This computer:** "Broto in the notch" turns it on and off (on by default on Mac and
  Windows); "Notch screens" chooses between all screens (default) or only some. Only the screen
  with the mouse opens; the others show the Broto closed.

On Mac, the notch is a Swift helper (`notch/`, ADR 0039) that draws the `notch/web` page; on
Windows, a window of the app itself with the same page. Both speak the same bridge
(`packages/types/src/notch.ts`, examples in `notch/protocolo/v1.json`).

## Install

Each release has one installer per system, and the release notes carry the steps. The app has no
Apple or Microsoft signature yet, so the first launch asks for a confirmation. After that, it opens
directly and updates itself.

**Mac**: `broto.chat-<version>-mac-arm64.dmg` (Apple Silicon) or `-mac-x64.dmg` (Intel).

1. Open the `.dmg` and drag broto.chat to Applications.
2. Open the app. macOS warns that it could not verify the app: click **Done**.
3. Right after, in **System Settings › Privacy & Security**, click **Open Anyway** and confirm with
   Touch ID or your password.

If the button does not show up, or if macOS says the app is damaged:

```sh
xattr -dr com.apple.quarantine /Applications/broto.chat.app
```

Without the Apple signature, macOS may ask for the permissions again (Screen Recording,
Accessibility) after each update.

**Windows**: `broto.chat-<version>-windows-x64-setup.exe`. If the browser asks, choose **Keep**; on
the "Windows protected your PC" warning, **More info › Run anyway**. It installs for you only,
without asking for administrator, in `%LOCALAPPDATA%\Programs\broto.chat`, with a shortcut in the
Start menu and on the desktop. To remove: Settings › Apps › broto.chat › Uninstall (the data in
`%APPDATA%\broto.chat` stays).

**Linux** (Debian, Ubuntu and derivatives): `sudo apt install ./broto.chat-<version>-linux-amd64.deb`.
Installed from the `.deb`, the app tells you about the new version and updating means installing
the new `.deb`. For the agents to use the screen: an X11 session and
`sudo apt install xdotool imagemagick`.

The `.zip` files for each system are the ones the app downloads to update itself. To check any
download, use the release's `SHA256SUMS` ([how to check](../../docs/verificar-lancamento.md)).

On the welcome screen, choose "On this computer" and the server starts by itself. Optional check:
`curl -s http://127.0.0.1:47821/api/health` returns the `publico` field.

## Package

From any system, at the repository root:

```sh
bun run app:mac            # build/broto.chat-<version>-mac-arm64.zip  (ARCH=x64 for Intel)
bun run app:windows        # build/broto.chat-<version>-windows-x64.zip
bun run --cwd apps/desktop scripts/instaladores.ts windows   # the -setup.exe (needs makensis)
bun run --cwd apps/desktop scripts/instaladores.ts mac       # the .dmg files (on the Mac, after both zips)
bun run --cwd apps/desktop scripts/instaladores.ts linux     # the .deb
bun run app:linux          # build/broto.chat-<version>-linux-x64.zip
bun run app:servidor       # build/broto-servidor-linux-x64.tar.gz (what instalar.sh downloads)
```

The server and the machine ship compiled (`bun build --compile`): the computer does not need Bun.
On Mac, the notch helper (`notch/`, ADR 0039) goes in as a universal binary (arm64 and x86_64) at
`Contents/Resources/broto-notch`, and the app is signed from the inside out
(`scripts/assinaturaMac.ts`): each piece before the one that contains it, all with the hardened
runtime, and the app last. The entitlements live in `recursos/entitlements.mac.plist`; the notch
helper gets none. `MAC_IDENTIDADE` swaps the identity (default `-`, ad-hoc). Outside the Mac the
app ships without the notch. Other `scripts/empacota.ts` variables: `ELECTRON_ZIP_DIR` (folder with
the already downloaded `electron-v<version>-<os>-<arch>.zip`, to package offline) and `RCODESIGN`
(path to rcodesign, to ad-hoc sign the Mac app outside the Mac). `--so-js` builds only the main and
the preloads, for development. The notch page (`notch-web`) is tested by hand with
`bun apps/desktop/scripts/notchWeb.ts <folder>` and `broto-notch --web <folder>`.
A `v<version>` tag runs the release workflow, which publishes all of this with the `SHA256SUMS`
that the app update and `instalar.sh` check.

### Binary smoke test

`empacota.ts` already runs this test by itself when the generated binary runs on the build machine (same system and architecture); if it fails, packaging stops.

Before calling a zip or binary good, start the compiled server and check:

```sh
bun run smoke:release build/servidor/broto-servidor   # path to the server binary
```

It uses temporary data and fails if `/api/health` does not answer, if the `publico` field is
missing, if the version is `dev`, if `/api/mcp/bridge` returns 404 or if the main agent is not named
Seiva.

## Develop

```sh
bun run --filter @broto/web build
cd apps/desktop && bun run build:js && bunx electron .
```

In development the app starts the server with `bun apps/server/src/main.ts` and the machine with
`bun apps/maquina/src/main.ts`.
