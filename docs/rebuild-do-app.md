# App rebuild on the computer

Walkthrough (automated in `scripts/rebuild-mac.sh`) to replace the installed app with a new `main` commit without taking the server down.

## Before the swap

1. Check the CI of `main` at the commit you will ship (ci and CodeQL green).
2. Make the database backup and run `integrity_check` on it.
3. Keep the current app as a rollback (`backup-app-pre-<commit>`).

## Swap

1. Ask the old app to quit.
2. If it does not quit within a few seconds (the quit request via `osascript` times out), end the old process with `pkill -9` before opening the new one. `scripts/rebuild-mac.sh` does this by itself, keeps the database and the previous app, and exits with an error if the server does not respond, or is not the expected commit, after the swap. With the old app alive, the new server does not come up. If the script dies from `kill -9`, the `rebuild.lock` lock stays in the work folder (`BROTO_REBUILD_DIR`, default `~/broto-rebuild`) and is removed by hand with `rmdir`. The database backup holds encrypted secrets, so the folder is owner-only (`chmod 700`).
3. Install the new app and open it.

## After the swap

1. `/api/health` answers 200, with the expected commit in `build.commit` and the `publico` field.
2. `/api/mcp/bridge` answers something other than 404 (401 or 405 are right).
3. Server and notch are running.
4. macOS asked for no Keychain access. The script waits one minute after the server answers, reads the `securityd` log since the swap and exits with an error if it finds "displaying keychain prompt" for the app. To run only this check: `scripts/rebuild-mac.sh --keychain-since "YYYY-MM-DD HH:MM:SS"`. In the ad-hoc app the server secret and the computer tokens live in owner-only files (ADR 0224), so the first start after that change may ask one last time, to move the old tokens: allow it, and that rebuild does not count.
5. If the server did not come up, put back the app kept as rollback and open it again.

## Occurrence log

When the old app does not quit, note here the command used to end the process and its output.

| Date | Commit | Command and output | Did Keychain ask for access? |
| --- | --- | --- | --- |
| 2026-12-15 | b67995b | `pkill -9` on the old app, then open the new one | not observed |
| 2026-12-15 | 6adb78c | osascript timed out (-1712), server and notch did not come up; `pkill -9` on the old app and open again | not observed |
| 2026-12-15 | 3ca7670 | new script: osascript timed out (-1712), "old app did not close in 10s: pkill -9", new server and notch came up (health 200, bridge 405) | not observed |
| 2026-12-15 | 684926c | new script: osascript timed out (-1712), waited 10s, `pkill -9`, new server and notch came up (health 200, bridge 405). Second clean occurrence in a row | not observed |
