# 0219. A release is not published without the Mac files

Date: 2026-12-24. Status: accepted. Replaces, in ADR 0039, the rule that the release goes out without
the Mac files when the `mac` job fails.

## Context

The `mac` job had `continue-on-error`, `publica-mac` was skipped when it did not pass and `finaliza`
published the draft anyway. In v0.2.38 GitHub gave no macOS machine: the release became "latest" with
no Mac file, the download page had no `.dmg` and nothing warned anyone.

## Decision

`finaliza` publishes only when `publica-mac` succeeded. Otherwise the run ends red with the reason and
the next step, the release stays a draft and the previous version stays "latest". "Re-run failed jobs"
completes the same draft. Publishing without the Mac is a manual command.

## Consequences

- A problem only on the Mac also delays the server, Windows and Linux files.
- The Docker image has its own job and can be ahead of the published release.
