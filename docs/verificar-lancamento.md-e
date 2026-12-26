# How to check a release

Each GitHub release (`v*` tag) carries the installers (`.dmg`, `-setup.exe`, `.deb`), the `.zip` files
the app downloads to update itself, the server for VPS and, besides them:

- `SHA256SUMS`: the SHA-256 of each file in the release. The desktop app and `instalar.sh` refuse what does not match.
- `broto-chat.cdx.json`: the SBOM, the list of all third-party dependencies with version and hash (CycloneDX 1.5 format), generated from the tag's `bun.lock`.

## Check the downloaded files

In the folder with the files and the `SHA256SUMS` of the same release:

```sh
# Linux
sha256sum --check --ignore-missing SHA256SUMS
# Mac
shasum -a 256 --check --ignore-missing SHA256SUMS
```

Each file must come out `OK`. Any `FAILED` means: do not install.

## Check where it came from (provenance attestation)

Each file in the release and the Docker image have a GitHub attestation, signed with Sigstore, that
says which repository, workflow and commit it came from. With the [GitHub CLI](https://cli.github.com):

```sh
gh attestation verify broto.chat-0.2.37-windows-x64-setup.exe --repo broto-chat/broto.chat
gh attestation verify oci://ghcr.io/broto-chat/broto.chat:0.2.37 --repo broto-chat/broto.chat
```

It must print `Verification succeeded!`. A file without an attestation, or with an attestation from another
repository, did not come from our release: do not install. Releases made before ADR 0146
have no attestation.

The attestation also comes inside the release (ADR 0168): `broto-chat.intoto.jsonl` covers the
Windows, Linux and server files, and `broto-chat-mac.intoto.jsonl` the Mac ones. With it the check
does not need the GitHub API:

```sh
gh attestation verify broto.chat-0.2.37-windows-x64-setup.exe --repo broto-chat/broto.chat --bundle broto-chat.intoto.jsonl
```

## Check the SHA256SUMS signature

When the release brings `SHA256SUMS.minisig` (ADR 0072), the sum was signed with the project's key.
With [minisign](https://jedisct1.github.io/minisign/) and the project's public key:

```sh
minisign -Vm SHA256SUMS -P <public key>
```

Without `SHA256SUMS.minisig`, the release is not yet signed (the key is yet to be generated): only the sum counts.

## Check the Mac app signature

When the release ships with Developer ID (ADR 0043), the app comes signed by the broto.chat team and
notarized by Apple, with the notch helper inside:

```sh
codesign --verify --deep --strict broto.chat.app
codesign -dv broto.chat.app 2>&1 | grep TeamIdentifier
spctl --assess --type execute --verbose broto.chat.app   # "accepted, source=Notarized Developer ID"
xcrun stapler validate broto.chat.app
```

While the signature is ad-hoc (ADR 0020), `TeamIdentifier` prints `not set` and `spctl` refuses:
that is expected. The app's automatic update runs the same checks before switching
versions, and refuses an app from another team or without the signature the current one has.

## A release without the Mac files is not published

A tag is only published with the Mac files in it. If the Mac job fails, is cancelled, is skipped or gets
no runner, or if the upload of its files fails, the run ends red, the release stays a draft and the
previous version stays "latest".

- To complete it, open the run in Actions and use **Re-run failed jobs**. The Mac job runs again (and asks
  for approval again), its files go into the same draft and the release is published.
- To publish without the Mac on purpose, check the draft's files and run
  `gh release edit v0.2.40 --draft=false --repo broto-chat/broto.chat`. Installed Mac apps find no
  update in such a release and report that they are up to date.
- The Docker image is pushed by its own job: it can have the new version while the release is a draft.

## Roll out the app version gradually

The desktop app only brings the version by itself where it has already been released (ADR 0194). Each installation
has a number from 0 to 99, drawn once and kept only on it. The release carries `liberacao.json` with the
released percentage:

```json
{ "percentual": 25 }
```

With 25, only installations numbered 0 to 24 see the version and install overnight. The workflow
publishes with 100, or with the repository's `LIBERACAO_INICIAL` variable (Settings, Secrets and
variables, Actions, Variables). To always start slowly, set `LIBERACAO_INICIAL` to `10`.

### Hold a version

Nobody else gets the version by itself:

```sh
echo '{"percentual": 0}' > liberacao.json
gh release upload v0.2.40 liberacao.json --clobber --repo broto-chat/broto.chat
```

Whoever already installed keeps it. To take it from whoever has it, publish a new version with the fix.

### Raise the percentage

The same command with the new number, for example 10, then 50, then 100:

```sh
echo '{"percentual": 50}' > liberacao.json
gh release upload v0.2.40 liberacao.json --clobber --repo broto-chat/broto.chat
```

Check what was published:

```sh
gh release download v0.2.40 --pattern liberacao.json --output - --repo broto-chat/broto.chat
```

The app rereads the file every 6 hours and installs the following night.

- Fetching by hand, **Update now** and **Try again** ignore the percentage.
- A release without `liberacao.json` applies to everyone (100).
- A malformed file, or a percentage outside 0 to 100, also counts as 100: it releases. Holding requires
  `{"percentual": 0}` written correctly, so check after uploading.
- `liberacao.json` stays out of `SHA256SUMS` and provenance because it changes after publishing.
- Pre-releases and drafts do not reach the app: it only reads the release marked as latest.

## Check the dependencies

The SBOM is for knowing what goes inside a version and cross-checking with vulnerability advisories, without downloading the code:

```sh
# how many dependencies and which
jq '.components | length' broto-chat.cdx.json
jq -r '.components[] | "\(.name) \(.version)"' broto-chat.cdx.json
```

It also serves tools that read CycloneDX (for example `osv-scanner --sbom broto-chat.cdx.json` or `grype sbom:broto-chat.cdx.json`).

To generate the same SBOM from the code, with no network: `bun scripts/sbom.ts [output.cdx.json]` (default `broto-chat.cdx.json`). Packages of the repository itself (`workspace:`, `link:`, `file:`) are left out: they are not third-party.

## Vulnerabilities in CI

The CI `auditoria de dependências` job runs `bun audit --audit-level=high` on every PR, on main and every Monday. A high or critical vulnerability breaks CI.

An exception only with a record: open an issue explaining why the advisory does not apply (or until when it stays), and add `--ignore <advisory ID>` to the command in `.github/workflows/ci.yml`, with a comment pointing to the issue. No issue, no exception.

## Check that the server starts (post-start)

The release only publishes if the packaged server actually starts. The smoke test starts the binary on a temporary port and data folder and checks:

- `/api/health` answers 200 and carries the `publico` field;
- `/api/mcp/bridge` answers something other than 404;
- the main agent's name (Seiva), after a sign-up;
- the served front end is the one from `main`: `broto-pet.js` carries the Broto reactions (`acompanha-digitacao`, `espiadinha`, `le-mensagem`).

Each check prints `ok` or `FALHA` with what was missing, and the script exits with an error if anything fails. It does not create a tag or a release. No zip or binary is accepted without passing through it.

```sh
bun run smoke:release <path to broto-servidor> [interface folder]
```

In CI, the release's `servidor-e-pc` job runs this on the x64 server extracted from the `.tar.gz`. To build and check on your machine: `bun scripts/build-release.ts [output folder]`. It builds the interface, compiles the server for the current machine (default `build/release`) and runs the smoke test. It publishes nothing, creates no tag or release.
