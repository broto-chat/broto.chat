# Mac app packaging: signing, notarization and update (issue #271)

Date: 2026-12-11. Author: Caio (platform).

## Today (read in the code)

- **Packaging:** `apps/desktop/scripts/empacota.ts` builds the app with `@electron/packager`, from
  any system, and closes one `.zip` per architecture (arm64 and x64). On release, the `mac` job
  of `lancamento.yml` runs on `macos-latest`.
- **Signing:** ad-hoc (`codesign --sign -`), with no Apple account (ADR 0020). With the PR of #505
  (ADR 0039), it becomes inside out, with hardened runtime and entitlements, and the notch helper
  goes into the package. Without `rcodesign`, a zip made outside the Mac comes out unsigned.
- **Updating:** `apps/desktop/src/principal/atualizacao/atualiza.ts`, our code. Overnight, with no agent
  working, it downloads the release zip from GitHub, checks the SHA-256 in `SHA256SUMS`, swaps the
  app in place and keeps the previous version; if the new one fails to open twice, it goes back by itself.

What this costs the person today:
1. On first use, Gatekeeper blocks the app downloaded through the browser. The README says to remove the
   quarantine in Terminal (`xattr -dr com.apple.quarantine`), which does not work for someone who is not
   technical.
2. Each version has a different ad-hoc signature, so macOS may ask again for Screen Recording and
   Accessibility after each update (TCC permissions are tied to the
   signature).
3. The SHA-256 checks the download's integrity, but does not say *who* made the zip: whoever controls the
   GitHub release controls the file and the sum together.

## Options

| | Signing | Notarization | Update | Cost | Risks |
|---|---|---|---|---|---|
| **A. As today** (ad-hoc + `atualiza.ts`) | ad-hoc | no | ours, with SHA-256 | zero | items 1 to 3 above; the app looks suspicious to whoever downloads it |
| **B. Developer ID + notarization + `atualiza.ts`** | Developer ID Application | `xcrun notarytool submit --wait` and `stapler staple` in the `mac` job | ours, and now it checks the new app's signature (`codesign --verify` and the Team ID equal to the current app's) before swapping | Apple Developer Program, 99 USD per year (personal or company account) | the certificate and the App Store Connect API key become CI secrets; if they leak, someone signs in our name (revoked through the Apple account) |
| C. Developer ID + Electron's `autoUpdater` (Squirrel.Mac) | Developer ID | yes | Electron's; requires a signed app and a server with the feed (or `update.electronjs.org`) | B's | trades our code, which already has automatic rollback and waits for agents to stop, for a mechanism that has neither |
| D. Developer ID + Sparkle | Developer ID | yes | Sparkle 2 (appcast signed with EdDSA) | B's | it is a native framework for AppKit apps; in an Electron app it becomes a third language and a bridge just to update |
| E. Mac App Store | Apple Distribution | store review | through the store | B's | mandatory sandbox: agents would not use the Mac's folders and apps as today. Unviable for the product |

`rcodesign` (Rust, open source) signs and notarizes outside the Mac, with the App Store Connect API
key. It is not needed: the `mac` job already runs on macOS and has `codesign` and `notarytool`.

## Recommendation

**B**, recorded in [ADR 0043](../adr/0043-assinatura-developer-id-e-notarizacao-do-mac.md). Keep `atualiza.ts`, which is ours and already has what matters (waits for agents, checks the
sum, rolls back by itself), and add Developer ID signing and notarization to the `mac` job when the
Apple account exists. The #505 code already leaves this one variable away: `MAC_IDENTIDADE` swaps
ad-hoc for the identity and turns on `--timestamp` and `spctl --assess`. What remains, in this order:

1. An Apple Developer Program account (Enrick's decision and cost: 99 USD per year).
2. CI secrets, never in the repository: the Developer ID certificate in `.p12` (base64) and its
   password, imported into a temporary keychain of the job, and the App Store Connect API key for
   `notarytool`. The keychain is deleted at the end of the job.
3. Notarize each architecture's zip, staple (`stapler staple`) the app and redo the zip.
4. `atualiza.ts` checks, before swapping, that the new app passes `codesign --verify --deep
   --strict` and has the same Team ID as the app that is running. This closes item 3: a zip swapped on
   GitHub does not pass without Apple's key.
5. The app's README loses the Terminal step.

While there is no account, A keeps applying, now with hardened runtime (#505), which is what
notarization requires; nothing that was done is lost.

## ADR request

For Téo (security): ADR "Developer ID signing, notarization and signature check on the
Mac app update", with option B, the secrets from item 2 (where they live, who has access,
how to revoke) and the Team ID check in `atualiza.ts`. It only takes effect after Enrick's yes to
the Apple account.
