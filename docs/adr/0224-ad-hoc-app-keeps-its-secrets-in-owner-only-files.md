# 0224. The ad-hoc app keeps its secrets in owner-only files

Date: 2026-12-24
Status: accepted

## Context

The Mac app is signed ad-hoc (ADR 0043 is still pending), so its identity changes on every build. The Keychain then asks for approval again, and `safeStorage` blocks the main process while the window is open. The server secret already moved to a file; the computer tokens had not.

## Decision

- In an app with no Team ID, the server secret (`dados/segredo`) and the computer tokens (`app.json`) are stored in files only the owner can read (0600), without `safeStorage`. Old values are moved once.
- A secret that exists and cannot be read is never replaced: the server does not start and the app offers to try again.
- A signed app keeps using the system vault.

## Consequences

Another program running as the same user can read these files. That is the price until the app has an Apple signature.
