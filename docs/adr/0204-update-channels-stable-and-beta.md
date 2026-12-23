# 0204. Update channels: stable and beta

Date: 2026-12-20 · Status: accepted

## Context

Every published version reached everyone. The development team needs to run the next version before
people do, without risking those who only want the firm product.

## Decision

- Two tracks: stable (`v0.3.0`) and beta (`v0.3.0-beta.1`). A tag with a suffix after the hyphen is beta.
- The release workflow marks a beta release as a pre-release and does not move the image's `latest` tag.
  The stable release stays the GitHub "latest", so the installer and the app with no channel chosen never see a beta.
- Server (VPS): `instalar.sh --canal beta` writes `CANAL=beta` into the environment. On beta, the installer
  and the updater use the most recent published release, pre-release included. Without `--canal`, the stored
  value holds. `--atualizar --canal C` switches the channel.
- Desktop app: the channel lives in Settings › The app (stable by default). Switching channel changes the
  lookup (`/releases/latest` or the release list) and forgets the version that was "ready".
- Version order follows semver: `0.3.0-beta.1` comes before `0.3.0`, `beta.2` after `beta.1`. Whoever is on
  beta receives the stable as soon as it passes the beta.
- Creating a tag or release stays with Enrick. Beta skips no check: SHA-256, Mac signature and automatic
  rollback apply the same.

## Consequences

Going from beta back to stable does not downgrade by itself: the person stays on the version they have
until the stable passes it. The automatic rollback of the app and the server keeps protecting a beta that does not open.
