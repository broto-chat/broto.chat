# 0168. OpenSSF Scorecard score: provenance in the release, images by hash, fuzzing and vulnerabilities with a deadline

- Status: accepted
- Date: 2026-12-17
- Related: 0072 (SHA256SUMS signature), 0146 (provenance attestation)

## Context

The OpenSSF Scorecard gives the repository 5.9. It is the score that anyone thinking of installing
broto.chat checks first. Part of what is missing is GitHub configuration or the age of the project.
Another part belongs to the repository and is fixed here:

- **Signed-Releases (0):** the files have had an attestation since ADR 0146, but it lives only in the
  GitHub API. The Scorecard looks at the release files.
- **Pinned-Dependencies (7):** the base images of the two Dockerfiles go by tag, and the installer
  downloads the Tailscale script and runs it without pinning a version.
- **Vulnerabilities (5):** five advisories in `css-what` and `minimatch`, which only arrive through
  dependencies of the mobile app.
- **Fuzzing (0):** no tests with generated input.

## Decision

- Each release's attestation goes into the release as `broto-chat.intoto.jsonl` (Windows, Linux and
  server) and `broto-chat-mac.intoto.jsonl` (Mac). It is the same Sigstore bundle that
  `gh attestation verify --bundle` accepts.
- Base images by tag and hash (`oven/bun:1.4@sha256:...`). The Docker Dependabot now also watches
  `apps/maquina`, and bumps tag and hash together.
- The Tailscale installer comes from a pinned commit of their repository. The Bun one and
  `scripts/instalar-vps.sh` stay as they are: the first has no per-commit address, and the second
  exists precisely to fetch the newest installer.
- A vulnerability that does not reach the product goes into `osv-scanner.toml`, with the reason and a
  deadline of three months. Once the deadline passes, it is reported again and the decision is
  reviewed.
- Property tests with `fast-check` (`*.fuzz.test.ts` files), starting with what strips secrets from
  the log and with cron, which receive text from outside. They run in `bun test`, without network.

## Outside the repository

These stay with whoever administers GitHub: immutable releases, `main` protection (required approval,
CODEOWNERS, applying to administrators) and the OpenSSF Best Practices badge. Review on every PR
raises Code-Review over time. Maintained and Contributors rise on their own with age and with
contributors.

## Consequences

- One more development dependency (`fast-check`, MIT).
- Updating a base image is a Dependabot PR, no longer a side effect of a build.
