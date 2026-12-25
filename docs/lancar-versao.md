# Release a version

A version comes out of a `v*` tag on `main`. The `.github/workflows/lancamento.yml` pipeline packages
everything and publishes the release. To check a release after it is published, see
[verificar-lancamento.md](verificar-lancamento.md).

## Walkthrough

1. **Version PR**, from the updated `main`, changing:
   - `version` in the root `package.json` and in `apps/desktop/package.json` (both the same). The server
     version comes from the root `package.json`, which `bun build --compile` embeds in the binary;
   - the `@broto/desktop` workspace line in `bun.lock`;
   - a new entry in `apps/server/src/versionNotes.ts`, with up to three short sentences the person
     reads after updating (no em dash).
   - if the person needs to do something after updating (update the server, reconnect an app),
     a step in `PASSOS` in the same file, with a `tipo` (steps of the same type in consecutive versions
     appear once, the one from the newest version) and, if any, the path in the app in `ir`.
   - in `packages/types/src/versions.ts`, `VERSAO_MINIMA_APP` goes up only when the server starts sending
     something the old app does not understand, and `VERSAO_MINIMA_SERVIDOR` only when the app starts depending
     on something new from the server. An old server, without the `versaoMinimaApp` field, does not block the app.
2. **Merge the PR.**
3. **Only after the merge, the tag**, on the commit where the version has already changed:

   ```sh
   git checkout main && git pull --ff-only
   grep '"version"' package.json        # must show the new version
   git tag v0.2.18 && git push origin v0.2.18
   ```

A tag created before the merge points to a commit with the old version, and the pipeline's first step
refuses it ("the tag matches the app version"). A tag cannot be deleted: bump to the
next version.

More than three tags sent at once do not trigger the pipeline; send one at a time.

Only an admin creates a `v*` tag, and a version tag cannot be deleted or moved
([seguranca-do-repositorio.md](seguranca-do-repositorio.md)). If the pipeline refuses the tag, or the
release comes out wrong, bump to the next version (version PR again, with the next `v*`).

4. **Approve the Mac job** on the run page (Review deployments › `lancamento-mac`). Without the
   approval, the release stays a draft.

## What the pipeline does

| Job | What comes out | When |
|---|---|---|
| `servidor-e-pc` | Server for VPS (x64 and arm64), Windows and Linux app (`.zip`), Windows installer (`-setup.exe`), `.deb`, SBOM. Starts the server from the package itself and checks `/api/health`. | Always |
| `imagem` | Docker image `ghcr.io/broto-chat/broto.chat` (amd64 and arm64), with the version and `latest`. The `HEALTHCHECK` runs `bun scripts/healthcheck.ts` (the slim image has no curl): it fails if `/api/health` does not give 200 with the `publico` field or if the MCP bridge gives 404. Without credentials the bridge answers 401, as expected; only 404 means a missing route. | Always; only publishes on a tag |
| `mac` | Mac app (`.zip` and `.dmg`, Apple Silicon and Intel), with the notch helper. With Apple secrets, signed and notarized (ADR 0043); without them, ad-hoc. | Always; on a tag, the release is not published without it |
| `publica` | Creates the draft release with the files, the `SHA256SUMS`, each file's provenance attestation and the notes: first "Install" (`apps/desktop/scripts/installationNotes.ts`), then the notes GitHub generates. | On a tag, after `servidor-e-pc` |
| `publica-mac` | Puts the Mac files in the release, with attestation, and redoes the `SHA256SUMS`. | On a tag, if `mac` succeeded |
| `finaliza` | Publishes the draft. After that the release is immutable. | On a tag. Ends red and keeps the draft unless `publica-mac` succeeded |

The `.zip` files are the ones the app downloads to update itself; the installers (`.dmg`,
`-setup.exe`, `.deb`) are what the person downloads the first time (ADR 0129).

Smoke test without publishing: Actions tab › release › **Run workflow**.

## When something fails

| Symptom | Cause and what to do |
|---|---|
| `servidor-e-pc` stops at "the tag matches the app version" | The tag was created before the version merge. A tag cannot be deleted: bump to the next version. |
| `mac` stays on "Waiting" | It is waiting for approval in the `lancamento-mac` environment (step 4). |
| The release stayed a draft and `finaliza` is red | The Mac files are not in it. Use **Re-run failed jobs**. To publish without the Mac on purpose, see [verificar-lancamento.md](verificar-lancamento.md#a-release-without-the-mac-files-is-not-published). |
| A workflow does not even start ("not allowed to be used") | An action outside the repository's list. See "Adding a new action" in [seguranca-do-repositorio.md](seguranca-do-repositorio.md). |
| `imagem` fails with `permission_denied: read_package` | The `broto.chat` package on GitHub does not give write access to this repository. On the package page › Package settings › Manage Actions access, add `broto-chat/broto.chat` with the Write role and run again. |
| `imagem` fails downloading BuildKit ("authentication required") | Docker Hub refused the anonymous download. Run the job again. The builder already pulls images through the `mirror.gcr.io` mirror, which avoids most of these refusals. |
| `mac` sits in the queue without starting | GitHub's Mac machine queue. Wait or cancel, then **Re-run failed jobs**. If it does not go out, check in the organization's Settings › Actions that GitHub's machines are enabled. |
| `mac` fails at "is Apple signing on?" | There is `MAC_TEAM_ID` without the Apple secrets: on a tag, the Mac does not go out ad-hoc by mistake. Put the secrets in the `lancamento-mac` environment or remove the variable. |

## After publishing

- The desktop app and the `vps` servers find the new version by themselves: they warn and install
  overnight, if no agent is working.
- If the desktop app's new version does not open properly, it goes back to the previous one by itself and
  refuses the undone one: the overnight run does not download it again. In This computer, "try again" removes the
  refusal and installs. The page reports the rollback to the workspace's server only once.
- Installations from before 0.2.15 still look at the old repository and need a
  manual update, once: on Mac and Windows, by downloading the installer; on a VPS, with
  `curl -fsSL https://raw.githubusercontent.com/broto-chat/broto.chat/main/instalar.sh | sudo sh -s -- --atualizar`.
