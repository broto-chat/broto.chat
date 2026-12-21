# 0194. Gradual rollout of desktop app versions

Date: 12/18/2026 · Status: accepted

## Context

The desktop app looks for a new version in the latest GitHub release. It notifies, shows the update pill and, in the early hours, installs by itself (with automatic rollback if the new one does not open). Every install gets the new version the same night. A defect that only shows up outside our testing reaches everyone at once, and there is no way to hold a version already published without deleting the release.

## Decision

- Each install draws once an integer from 0 to 99 and stores it in its own file in the app folder (`sorteio-de-atualizacao.json`), outside `app.json`. The number does not go to the Broto page nor leave the machine. File missing or with an invalid number: draw again.
- The release carries `liberacao.json` with `{ "percentual": N }`, from 0 to 100. It is a file of the release itself because the workflow already publishes files there, and swapping a file (`gh release upload --clobber`) does not touch the notes or the packages. It stays outside `arquivos/` in the workflow, and so outside the signed `SHA256SUMS` and the provenance, which do not change after publishing.
- The automatic lookup only brings the version (notice, pill and early-hours install) if `number < percentual`. Looking by hand, **Update now** and **Try again** ignore the percentage: whoever asks for the version gets it.
- A release without `liberacao.json` counts as 100: those are the ones from before this decision, which already went out to everyone.
- A file that does not download, is not JSON, or has a percentage outside 0 to 100 also counts as 100. It is the safe behavior: the percentage is only for going slowly, and the version itself has already passed SHA-256, the signature and automatic rollback. If a broken file held the version, a typo would leave everyone stuck on an old version, maybe with the flaw the new one fixes, and nobody would notice because nothing warns. Releasing keeps the app on the same path as before this decision. To hold on purpose, the file must say `0`.
- The `lançamento` workflow publishes `liberacao.json` with 100, or with the repository variable `LIBERACAO_INICIAL`. A value that is not an integer from 0 to 100 stops the release. Prereleases and drafts stay out: the app only reads the release marked as latest.
- The rule (read the percentage, validate and draw the number, decide) lives in `packages/tipos/src/liberacao.ts`, with tests.

## Consequences

- Holding a version is swapping the file for `{ "percentual": 0 }`; raising it is swapping for a larger number. The app reads again every 6 hours. The step by step is in `docs/verificar-lancamento.md`.
- A held version does not appear to whoever did not look by hand: that person does not see the pill until their turn comes. Whoever had already seen the version keeps seeing it.
- Getting the file wrong releases to everyone. Whoever holds a version checks the published file (the step by step shows how).
- The number identifies nobody and does not go to the server: there is no way to tell from outside which band each install is in.
