# 0058. New server version: on-screen notice, Update button and early morning

- Status: accepted
- Date: 2026-12-14
- Related: 0020 (Mac app), 0024 (desktop app), 0043 (Mac signing)

## Context

The desktop app already updated itself in the early morning, but only announced the new version inside the
"This computer" screen. On a VPS, updating meant running `instalar.sh --atualizar` over SSH: nobody
knew there was a new version, and whoever does not use a terminal did not update.

The server runs as the `broto` user, with `NoNewPrivileges` and `/opt` read-only. It cannot
replace its own program, and should not: giving root to the process that talks to the internet would be worse.

## Decision

1. **The server looks for** the newest release on GitHub every 6 hours, only when it knows how it was
   installed (`BROTO_INSTALACAO=vps` or `docker`). In the desktop app, in development and in tests
   the variable does not exist and nothing is looked for. The release counts if its version is higher, and on the VPS
   only if it has the server package and `SHA256SUMS`.
2. **Who sees and updates** is the owner of the server's first workspace. With open signup, whoever creates
   another workspace later does not touch the server.
3. **The screen.**
   - A banner at the top: "The server has version X", with Update now and Later. "Later" hides
     only that version.
   - Settings › Server: current version, the new one with notes, Update now, Check now and
     "Update automatically in the early morning" (on by default).
   - On Docker there is no button: the screen shows the command.
   - In the desktop app the same banner shows the app's new version, and the app gives a system notice
     once per version. It starts checking every 6 hours, with automatic updates on or not.
4. **The trigger.** The button, or the early morning (between 4am and 5am, with no agent working), writes
   `atualizar.pedido` in the data folder. A systemd `.path` unit sees the file and runs
   `/usr/local/sbin/broto-chat-atualiza` as root.
5. **The updater does not read the request.**
   - It only checks that the file exists and deletes it.
   - Then it runs the usual `instalar.sh --atualizar`: downloads the newest, checks the SHA-256, swaps
     and goes back to the previous one if the new one does not start.
   - A compromised server cannot choose a version or pass an argument to root.
   - The result (`atualizar.resultado`) and the log are created in a root-owned folder and moved to the data
     folder with `mv`, which does not follow links.
6. **After the request.**
   - The page checks the version every 3 seconds and reloads when it changes.
   - If it did not work, the screen shows the installer's sentence and says the previous one is still running.
   - The early morning does not retry a version that failed; the button does.
7. **Servers already installed** get the updater the next time they run `--atualizar`. Until
   then, the screen shows the command in place of the button.

## Consequences

- On the VPS, updating becomes one click, or nothing: the version goes in during the early morning.
- Root stays out of the server's reach. The only path between the two is a file whose
  existence triggers the same update the person would run over SSH.
- The updater fetches `instalar.sh` from `main`, like the documented command. A change in the
  installer applies to the following updates without needing a release.
- "Early morning" is the server's clock; VPSs are usually on UTC.

## Addendum (#463): copy first, rollback with the database and `--sem-atualizar`

- Before replacing the program, `--atualizar` keeps a copy of the database at
  `/var/lib/broto-chat/broto.db.antes-da-atualizacao`, made with the previous program (the new one may
  migrate the database). If the copy fails, nothing is replaced.
- If the new version does not answer on `/api/health` within 60 s, the program goes back and so does the database from that
  copy. The new version's database stays in `broto.db.quebrado`, for analysis.
- `--sem-atualizar` does not install the updater and turns off the one already present: the version only changes with
  `--atualizar` run by hand. The screen's button has no effect on that server.

## Note: details of the request on the server

- The server writes the request alongside (`atualizar.pedido.tmp`) and renames it, so the updater never
  sees the file half-written.
- A request with no result in 20 minutes counts as unserved (the updater did not run), and an abandoned
  request older than that is deleted when the server starts.
- The result only closes the request if it is from after it. The version already running stops being
  news.
- The check runs every 15 minutes and only goes to GitHub every 6 hours. On the beta channel the list comes from
  newest to oldest: the first valid version that is not new ends the search.
