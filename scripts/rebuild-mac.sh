#!/bin/bash
# Replaces the broto.chat app installed on the Mac with a build of main, with no tag and no release.
# Usage: scripts/rebuild-mac.sh   (from inside the repository clone)
#        scripts/rebuild-mac.sh --keychain-since "YYYY-MM-DD HH:MM:SS"   (only the Keychain check)
# Optional variables: BROTO_APP, BROTO_DB, BROTO_PORTA, BROTO_REBUILD_DIR (where backups and the worktree live).
# Order: build -> database backup (with the server still up) -> app swap -> checks /api/health.
# If the backup fails, exits with an error and does not swap the app. If the server does not answer after the swap,
# exits with an error and says where the saved app is for rollback. Step by step: docs/rebuild-do-app.md
set -euo pipefail
APP="${BROTO_APP:-/Applications/broto.chat.app}"
keychain_check() {
  local found
  found=$("${BROTO_LOG:-/usr/bin/log}" show --style compact --start "$1" \
    --predicate 'process == "securityd" AND eventMessage CONTAINS "displaying keychain prompt"') ||
    { echo "ERROR: could not read the macOS log, Keychain check not done"; return 1; }
  if grep -F "displaying keychain prompt for $APP(" <<<"$found" | cut -c1-120; then
    echo "ERROR: macOS asked for Keychain access since $1"
    return 1
  fi
  echo "Keychain: no access prompt since $1"
}
if [ "${1:-}" = "--keychain-since" ]; then keychain_check "${2:?start time}"; exit; fi
REPO="$(git rev-parse --show-toplevel)"
DB="${BROTO_DB:-$HOME/Library/Application Support/broto.chat/dados/broto.db}"
PORTA="${BROTO_PORTA:-47821}"
BASE="${BROTO_REBUILD_DIR:-$HOME/broto-rebuild}"
umask 077
mkdir -p "$BASE"
chmod 700 "$BASE"
mkdir "$BASE/rebuild.lock" 2>/dev/null || { echo "ABORT: a rebuild is already running ($BASE/rebuild.lock)"; exit 2; }
WT=""
trap 'rmdir "$BASE/rebuild.lock" 2>/dev/null; [ -n "$WT" ] && git -C "$REPO" worktree remove --force "$WT" 2>/dev/null || true' EXIT
saude() { curl -s -m 3 "127.0.0.1:$PORTA/api/health" || true; }
commit_de() { printf '%s' "$1" | sed -n 's/.*"commit":"\([0-9a-f]*\)".*/\1/p'; }

git -C "$REPO" fetch -q origin
SHA=$(git -C "$REPO" rev-parse --short=7 origin/main)
echo "commit: $SHA"
[ "$(commit_de "$(saude)")" = "$SHA" ] && { echo "app is already at $SHA, nothing to do"; exit 0; }

WT="$BASE/wt-$SHA"
git -C "$REPO" worktree remove --force "$WT" 2>/dev/null || true
git -C "$REPO" worktree add --detach "$WT" origin/main >/dev/null
cd "$WT"
bun install --frozen-lockfile
bun run build
bun run app:mac
NOVO="$WT/apps/desktop/build/pacote/broto.chat-darwin-arm64/broto.chat.app"
[ -d "$NOVO" ] || { echo "ERROR: package not built"; exit 1; }
codesign --verify --deep --strict "$NOVO"

# backup of the real database, before stopping the server
[ -f "$DB" ] || { echo "ERROR: $DB does not exist"; exit 1; }
BK="$BASE/backup-db-antes-$SHA.db"
rm -f "$BK"
sqlite3 "$DB" ".backup '$BK'"
TAM=$(stat -f %z "$BK")
IC=$(sqlite3 "$BK" "pragma integrity_check")
NT=$(sqlite3 "$BK" "select count(*) from sqlite_master where type='table'")
echo "database backup: $TAM bytes, integrity=$IC, tables=$NT"
if [ "$TAM" -lt 100000 ] || [ "$IC" != "ok" ] || [ "$NT" -lt 5 ]; then
  echo "ERROR: invalid database backup, app NOT swapped"; rm -f "$BK"; exit 1
fi

# keeps the current app for rollback
ANT=$(commit_de "$(saude)")
ROLLBACK="$BASE/backup-app-pre-$SHA"
rm -rf "$ROLLBACK"
cp -R "$APP" "$ROLLBACK"

# the quit request via osascript often times out; without closing the old one, the new server does not start
osascript -e 'quit app "broto.chat"' || true
for _ in $(seq 1 10); do pgrep -f "$APP/Contents" >/dev/null || break; sleep 1; done
if pgrep -f "$APP/Contents" >/dev/null; then
  echo "old app did not close in 10s: pkill -9"
  pkill -9 -f "$APP/Contents" || true
  sleep 2
fi
pkill -9 -f broto-servidor || true
pkill -9 -f broto-notch || true
sleep 2
pgrep -f "$APP/Contents|broto-servidor|broto-notch" >/dev/null && { echo "ERROR: old process still alive, app NOT swapped"; exit 1; }

rm -rf "$APP"
cp -R "$NOVO" "$APP"
codesign --verify --deep --strict "$APP"
SWAPPED_AT=$(date "+%Y-%m-%d %H:%M:%S")
open "$APP"

r=""
for _ in $(seq 1 24); do r=$(saude); [ -n "$r" ] && break; sleep 10; done
echo "$r"
[ -n "$r" ] || { echo "ERROR: server did NOT come up after the swap. Rollback: $ROLLBACK"; exit 1; }
[ "$(commit_de "$r")" = "$SHA" ] || { echo "ERROR: the running server is not commit $SHA. Rollback: $ROLLBACK"; exit 1; }
echo "bridge GET: $(curl -s -o /dev/null -w '%{http_code}' "127.0.0.1:$PORTA/api/mcp/bridge") (404 is an error)"
pgrep -fl broto-servidor || echo "server NOT running"
pgrep -fl broto-notch || echo "notch NOT running"
echo "previous app was ${ANT:-unknown}. Rollback: $ROLLBACK. Database: $BK"
sleep "${BROTO_KEYCHAIN_WAIT:-60}"
keychain_check "$SWAPPED_AT" || { echo "Rollback: $ROLLBACK"; exit 1; }
