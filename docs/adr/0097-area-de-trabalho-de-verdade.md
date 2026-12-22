# 0097. A computer with a real desktop, and a thumbnail that does not flicker

- Status: accepted
- Date: 2026-12-15
- Related: 0010 (machines), 0059 (team machine and help on screen), 0096 (vault on screen)

## Context

Each agent's screen was an Xtigervnc with a simple window manager and the browser on a gray
background. Whoever opened it saw a loose window, with no bar, no folders, no terminal: it did not
look like a computer, and the person taking over the screen had nowhere to start.

The thumbnail on the agent's panel flickered and stuttered. Every 3 s the image was rebuilt (vanishes
and comes back), asked for the full-screen PNG (~100 KB) and, with the screen off, turned the screen
on just to take the picture.

## Decision

1. **Full desktop, piece by piece.** With the pieces installed (`xfwm4`, `xfce4-panel`, `xfdesktop`,
   `xfsettingsd`, `thunar`, `xfce4-terminal`, `dbus-x11`), each screen starts its own D-Bus bus and
   the pieces in this order: settings, windows, desktop and bar. A piece that dies comes back on its
   own, up to 3 times in 10 minutes. Without them, the screen keeps the simple manager.
2. **Broto look, written into the agent's HOME.** Bar on top (applications menu, open windows, clock),
   dock at the bottom (browser, files, terminal), wallpaper drawn on the spot and a local start page,
   "Lia's Computer". Windows without compositing and without vertical sync, which over VNC only burn
   CPU. The look is only rewritten when its version changes: what the person adjusts stays.
3. **There is only one browser.** The dock shortcut opens the agent's same profile. When the agent
   needs the browser and the open one is not its own (the person opened it from the dock), it closes
   that one and opens its own: the logins stay in the profile. On the full desktop, the browser opens
   maximized, respecting the bar and the dock.
4. **Installation.** `broto preparar`, the two installers and the machine image install the pieces
   without the recommended packages. The diagnostics say whether the screen has the full desktop or
   only the manager.
5. **A light thumbnail that does not flicker.** A dedicated command (`miniatura`) returns a reduced
   JPEG (~3 KB) of the screen only if it is already on, does not count as use and never turns the
   screen on; when it is off, the route returns 204. On the page, the resting desktop is always
   underneath; the new picture only replaces the old one after it has loaded, one request at a time,
   only with the thumbnail visible and the tab in view (every 2.5 s while working, every 15 s while
   idle). A single-color picture (screen still drawing) is dropped. A person's computer never becomes
   a thumbnail.
6. **The agent knows where it is.** The prompt describes the desktop and says that a program with a
   window run through the commands opens on its screen.

## Consequences

- Whoever takes over the screen finds a computer: menu, folders, terminal and browser, as on Linux.
- About 60 MB more on the screen's installation; memory per agent rises little (the pieces are small
  and run without compositing).
- The thumbnail costs ~3 KB every 2.5 s, only while someone is looking.
