# 0170. Test temporaries: one folder per run, deleted at the end

- Status: accepted
- Date: 2026-12-17
- Related: 0087 (project contract), 0159 (code shape for agents)

## Context

Each `bun test` left close to a hundred folders in the system temp directory (`os.tmpdir()`): about
130 test files created the folder with `mkdtempSync`, and some of them did not delete it, or deleted
only the first of several. The explorer and the piloting deleted the Chrome profile right after the
`kill`, with Chrome still writing, and the profile came back. With several sessions running the suite
all day, the temp directory reached 4.9 GB and the gates fell over with a full disk.

## Decision

1. **One folder per run.** The root `bunfig.toml` loads `scripts/preload-testes.ts` before the tests.
   It creates `broto-testes-<pid>-*` in the temp directory, points the process's `TMPDIR`, `TMP` and
   `TEMP` at it and deletes it in the global `afterAll`. Everything that the test or the product code
   creates with `tmpdir()` inside the process, and the children that inherit the environment, lands
   there. A run that died midway (a process that no longer exists) is deleted by the next run; one
   from another live session stays.
2. **One way to create a folder in tests:** `pastaTemporaria('prefixo-')`, from
   `@broto/tipos/temporaria` (in scripts and in the CLI, through the relative path of the same file).
   The 133 test files that used `mkdtempSync` now use it.
3. **Rule `temporaria-de-teste`** in `broto.json`: `mkdtemp(` in `*.test.ts` and `*.test.tsx` fails,
   with examples. It entered with no cases in the ratchet.
4. **The explorer's and the piloting's Chrome** is terminated and awaited before the profile is
   deleted, and the profile also goes away when Chrome never gets to open. `fecha()` became
   asynchronous.
5. **Tests do not read the machine's disk.** The server's disk lock (ADR 0148) only measures space
   through the `disco` dependency of `criaApp`, and only `main.ts` passes the real reading. Without
   it, nothing locks on disk. Before, with less than 2 GB free on the Mac, about 200 server tests got
   507. The lock's test injects a full disk and a free disk, and checks that without the reading the
   server does not lock.

## Consequences

- Running a test file from inside a package (`cd apps/server && bun test`) does not read the root
  `bunfig.toml` and has no run folder. The gates and CI run from the root.
- `Bun.spawn` without `env` does not see a `TMPDIR` changed at runtime; whoever needs the child to use
  the run folder passes the environment explicitly.
- The disk used during a run stays the same; what no longer exists is the accumulation between runs.
