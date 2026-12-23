# 0043. Mac app: Developer ID, notarization and signature check on update

- Status: proposed. It only takes effect after Enrick's yes to the Apple Developer Program account
  (99 USD per year). Until then ADR 0020 (ad-hoc signing) holds, now with the hardened runtime from
  ADR 0039.
- Date: 2026-12-11
- Task: #271 (study in `docs/pesquisa/empacotamento-mac.md`)
- Completes: [0020](0020-app-para-mac.md) and [0039](0039-notch-do-mac-ajudante-swift.md)

## Context

The Mac app ships signed ad-hoc. That costs three things (detail in the study):

1. Gatekeeper blocks first use, and the README tells users to remove the quarantine in Terminal.
2. Each version has a different signature, and macOS may ask again for Screen Recording and
   Accessibility after every update.
3. `atualiza.ts` checks the SHA-256 of the zip, but the sum comes from the same GitHub release as the
   zip. Whoever can swap the release swaps both together. The sum proves the download arrived
   whole, not who made it.

The study compared staying as is, Developer ID with our `atualiza.ts`, Electron's `autoUpdater`, Sparkle
and the Mac App Store. The second option won.

## Decision

**Sign with Developer ID and notarize in the `mac` job of `lancamento.yml`, and keep
`atualiza.ts`.** Our updater already waits for the agents to stop and rolls back on its own if the new version
does not open. `autoUpdater` and Sparkle do neither. The Mac App Store requires a sandbox,
which would take the Mac folders and apps away from the agents.

### At release

1. The certificate goes into a temporary keychain of the job, created with a random password generated right there,
   never into the login keychain. The cleanup step runs with `if: always()` and deletes the keychain
   and the decoded files, even when the job fails.
2. `empacota.ts` signs from the inside out (ADR 0039) with `MAC_IDENTIDADE` = the
   "Developer ID Application" identity, with `--timestamp` and the hardened runtime. With the Team ID,
   `disable-library-validation` leaves the entitlements, because it only exists because of ad-hoc.
3. Each zip (arm64 and x64) goes to `xcrun notarytool submit --wait` with the App Store
   Connect API key. Then `xcrun stapler staple` runs on the app, the zip is rebuilt (`ditto -c -k
   --keepParent`) and only then is `SHA256SUMS` computed. Notarization rejected fails the release:
   nothing is published without it.
4. The final step checks: `codesign --verify --deep --strict`, `spctl --assess --type execute` and
   `stapler validate`. With ad-hoc `spctl` always refuses, so it only runs with Developer ID.
5. If notarization is rejected, the job shows the `notarytool log` report (each rejected file and the
   reason), which has no secret. The path and content of the API key are never printed.
6. `empacota.ts` deletes only the folder of the system and architecture it is packaging: the job
   packages arm64 and x64 in sequence, and `notarizaMac.ts` needs both apps afterwards.

### CI secrets

| Secret | What it is |
| --- | --- |
| `MAC_CERT_P12_BASE64` | Developer ID Application certificate with the private key, `.p12` in base64 |
| `MAC_CERT_SENHA` | `.p12` password |
| `ASC_KEY_ID`, `ASC_ISSUER_ID` | identifiers of the App Store Connect API key |
| `ASC_KEY_P8_BASE64` | the API key (`.p8`) in base64, for `notarytool` |

`MAC_IDENTIDADE` and the Team ID are not secret and stay as an environment variable.

Rules:

- **In a GitHub environment, not in the repository:** the `lancamento-mac` environment holds the secrets, only
  runs for `v*` tags and asks for Enrick's approval on each run. `workflow_dispatch` (smoke test)
  and PRs do not enter it and keep signing ad-hoc. No workflow uses
  `pull_request_target`.
- **Only in the step that needs it:** the secrets go through `env:` in the import step and the notarize step,
  never on the whole job. The decoded files stay in `$RUNNER_TEMP` and are deleted at the end.
  Nothing is printed (`set +x` and no `echo` of a variable).
- **No third-party action with access to the secrets:** the keychain is built with macOS `security`.
  Every action in the `mac` job is pinned by SHA.
- **The API key with the minimum role:** "Developer" in App Store Connect, never "Admin". It
  notarizes, but does not touch the account.

### Who has access

- The Apple account is Enrick's (Account Holder). Only he generates and revokes the certificate and the key.
- On GitHub, whoever administers the repository can replace or delete the secrets, but not read them.
  `CODEOWNERS` already puts `.github/` under Enrick's review, so a workflow that tries to leak a
  secret goes through him.
- Agents never receive the `.p12`, the password or the `.p8`, neither through chat nor through the vault. Enrick
  uploads the secrets himself, directly in the repository settings.

### How to revoke

If a secret leaks (or is suspected):

1. Revoke the API key in App Store Connect (Users and Access, Keys).
2. Revoke the certificate at developer.apple.com and ask Apple, through program support, to
   mark the leak date. Signatures dated after it stop being valid, and old ones, with an earlier
   timestamp, keep opening.
3. Delete the secrets from the `lancamento-mac` environment and generate a new certificate and key.
4. Publish a new version signed with the new certificate. The Team ID does not change with the
   certificate, so the `atualiza.ts` check keeps accepting the new version.
5. Record the case in a security issue, with the timeline.

### On update (`atualiza.ts`)

Before swapping the app, besides the SHA-256:

1. `codesign --verify --deep --strict` on the new app. If it fails, no swap.
2. Read the Team ID of the running app and check the new one against the requirement
   `anchor apple generic and certificate leaf[subject.OU] = "<Team ID>"` (`codesign --verify -R`).
   Only the Apple chain with the same team passes.
3. `spctl --assess --type execute` on the new (notarized) app.
4. Never downgrade: if the current app has a Team ID and the new one does not (ad-hoc or unsigned), the
   update is refused and logged.
5. One-time transition: today's ad-hoc app has no Team ID to compare. It accepts the first Developer ID
   version if it passes items 1 and 3 and the Team ID is the one fixed in the code
   (constant `TEAM_ID_BROTO` in `apps/desktop/src/assinaturaApp.ts`: the desktop app does not
   depend on `packages/config`, and a constant in the code only changes with review). From then on,
   item 2 applies.

With this, a zip swapped on GitHub does not pass without Apple's key. This closes item 3 of the
context.

## Consequences

- Whoever downloads opens the app without going through Terminal. The app README loses that step.
- macOS permissions (Screen Recording, Accessibility, microphone) stay tied to the Team ID and
  stop being asked for on every version.
- Fixed cost of 99 USD per year, and the release now depends on Apple's notarization service. If it
  goes down, the release waits.
- A high-value secret enters CI. That is why it stays in the environment with approval and only for tags.
- `atualiza.ts` gains code that only runs on the Mac. The tests simulate the output of `codesign` and
  `spctl`, without calling Apple (tests without network).
- Implementation, after the yes: secrets and environment (Enrick), `lancamento.yml` steps (Caio),
  check in `atualiza.ts` with tests (Caio, with security review by Téo).

## Implementation (#484)

The code is already ready and off: without the secrets, the `mac` job stays ad-hoc as today. To
turn it on, after the account:

1. On GitHub, create the `lancamento-mac` environment with the five secrets from the table and the variable
   `MAC_TEAM_ID`. Three rules hold the security:
   - the secrets exist only in the environment, never as repository secrets (there, any branch
     with the workflow changed would read them);
   - the environment accepts only `v*` tags and has Enrick as required reviewer (a
     `workflow_dispatch` fired on a tag also enters it);
   - a ruleset for `v*` tags limits who can create them.
   On the next smoke test, the `mac` job page must show no environment.
2. Put the same Team ID in `TEAM_ID_BROTO` (`apps/desktop/src/assinaturaApp.ts`) and release
   a still ad-hoc version with it: that is the one that accepts the first Developer ID version.
3. Release the next version: the job imports the certificate, signs with
   `entitlements.mac.devid.plist`, notarizes with `scripts/notarizaMac.ts` and checks everything.

With `MAC_TEAM_ID` defined, a tag without the secrets fails instead of going out ad-hoc.
