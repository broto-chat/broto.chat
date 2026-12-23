# 0129. Installers: .dmg on Mac, -setup.exe on Windows and .deb on Linux

Date: 2026-12-16 · Status: accepted

## Context

Up to 0.2.16, a release shipped only one `.zip` per system. On Windows, people unzipped the folder and went looking for `broto.chat.exe`, with no shortcut, no uninstall and no idea where to leave the folder. On Mac, they unzipped the file and removed the quarantine through the Terminal. The release notes did not say what to download.

## Decision

- **Windows: NSIS installer** (`broto.chat-<v>-windows-x64-setup.exe`), built on the release's Linux with `makensis`.
  - Installs for the current user only, with no administrator prompt, in `%LOCALAPPDATA%\Programs\broto.chat`. The app lives in the `app` subfolder, which is the folder the automatic update swaps. The uninstaller stays outside it, so it does not vanish in an update.
  - Creates shortcuts in the Start menu and on the desktop, and shows up in Apps for uninstalling.
  - Closes the running app before replacing files, and offers to open the app at the end.
  - Uninstalling keeps the data (`%APPDATA%\broto.chat`).
- **Mac: one `.dmg` per architecture**, with the app and a shortcut to Applications, for dragging. It is built after notarization, with the app already stapled. With a Developer ID, the dmg is also signed, notarized and stapled.
- **Linux: one `.deb`** that puts the app in `/opt/broto.chat`, the `broto.chat` command, the menu shortcut and the icon. The `postinst` sets the Chromium sandbox to setuid.
- **The automatic update still goes through the `.zip` files.** When the app folder does not belong to the user (the `.deb` in `/opt`), the app does not try to replace itself: it announces the new version and asks for the new installer.
- **The notes of each release start with "Install":** what to download and the steps for each system, including, while the Mac is not notarized, "Open Anyway" and `xattr`. GitHub generates the rest of the notes.
- `SHA256SUMS` also covers the installers.
- The icon goes into `broto.chat.exe` only when the package is built on Windows itself: elsewhere,
  rcedit would ask for wine. The installer carries `broto.ico` either way.

## Consequences

- Downloading and installing works like any other app: open the installer or drag to Applications.
- The Windows installer takes a few minutes to compress at release time (solid LZMA) and ends up around 200 MB.
- Without a Microsoft signature, SmartScreen warns the first time. Without notarization, the Mac asks for "Open Anyway". Both go away once the certificates exist.
- Linux via `.deb` does not update itself. Anyone who wants automatic updates uses the `.zip`.
