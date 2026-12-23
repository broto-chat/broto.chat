# 0180. Project environment in the contract

- Status: accepted
- Date: 2026-12-17
- Related: 0087 (project contract), 0135 (install without asking), 0136 (team tool installed once)

## Context

A project that requires Node 22 ran the gates on a VPS with Node 20: typecheck and tests failed in a
way that did not state the cause. Tools such as `jq` were installed by hand on each machine. The
project had nowhere to say what environment it needs, and each machine stayed as it was.

## Decision

1. **`ambiente` section in `broto.json`:** `node` (a version like `22`, `22.11` or `22.11.0`) and
   `preparar`, a list of up to 20 steps with `nome`, `confere` (returns 0 when already ready) and
   `instala`. The steps have the same trust as the gates: they are commands from the repository
   itself.
2. **Broto prepares before the gates.** If the `node` on the PATH is not the requested version, it
   uses the one in the cache (`$BROTO_CACHE`, otherwise `~/.cache/broto/node`) or downloads the newest
   match from nodejs.org, checks the sha256 against the published `SHASUMS256.txt` and unpacks it into
   the cache. Each step runs `instala` only if `confere` fails, and checks again afterwards.
3. **The gates run with the environment's PATH.** An environment that cannot be prepared becomes the
   `ambiente` gate failing, with the reason, and the other gates do not run.
4. **The agent reads how to use it.** The verification states the `export PATH=...` line for its
   commands in the repository.

## Consequences

- The same project runs the gates with the same Node on any VPS or machine, with nobody installing
  anything.
- The first preparation downloads about 30 MB of Node; later ones use the cache.
- Linux and macOS only (x64 and arm64). On Windows the `ambiente` gate fails saying so.
