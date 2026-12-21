# 0158. Measured performance with a ratchet and per-function piloting on the map

- Status: accepted
- Date: 2026-12-17
- Related: 0088 (function map and proofs), 0090 (proofs in the task), 0094 (version explorer)

## Context

Teams that merge thousands of agent PRs a month show that speed does not have to cost
performance: they measure on every version the cold start, the typing latency in a long conversation and the
idle memory, and the number does not get worse. broto.chat measured none of that. `bun run prova` only opened
the screens and took screenshots, and verifying a function depended on whoever read the screenshot knowing how
to get there.

The function map was already the common vocabulary (0088). What was missing was saying, for each function, how a
person gets there and what they see at the end, in a format that a script follows and an agent reuses
instead of spending tokens discovering the screen again.

## Decision

1. **Measurements over the demo, in headless Chrome**, through the same debugging protocol as the
   explorer (`packages/motor/src/piloto.ts`), each round in a new Chrome, with an empty profile:
   - `abertura-ms`: from the start of navigation to the first useful screen, the moment the target
     `abertura.pronta` (on Home, the "Pede você" button, which only appears with the data) is visible.
     Checked on every page change, by a mutation observer, not by a fixed wait nor on
     every frame (requestAnimationFrame is left for animation, rule `remendo-de-ordem`).
   - `digitacao-ms`: median time between the key and the end of the work it causes (React, synchronous
     effects and forced layout), over 40 keys in the message field of #geral. The
     demo gained 160 old messages in #geral; the screen loads the last 100. The p90 goes
     in the report, outside the ratchet.
   - `memoria-js-bytes`: JS heap used in the long conversation after settling and two garbage collections.
   - `bundle-bytes` and `bundle-gzip-bytes`: the `.js` and `.css` of the web production build
     (`apps/web/dist/assets`), without the demo.

   `--desempenho` runs 5 rounds and uses the median, and writes everything to `prova/desempenho.json`: the
   rounds, minimum, maximum and spread of each measurement, the bundle per file and the machine.
   "Settling" is waiting 300 ms without a DOM change (up to 6 s), never a fixed sleep.
2. **The ratchet lives in `broto.desempenho.json`**, next to the contract, and `broto.json` points to
   it (`desempenho`), as it does with the map. A separate file because `--descer` rewrites the
   references, and the performance diff stays apart from the rules diff. It says what to measure (routes
   and targets), how many rounds and, per measurement, `referencia` and `folga` (fraction). It is a trust file:
   a PR that touches it never merges by itself.
3. **Slacks** (measured on this machine, four rounds of 5): the median opening varied from 982 to
   1200 ms between rounds (22%), typing from 14.0 to 15.0 ms (7%) and memory from 13.9 to
   14.7 MB (6%). The bundle is the same on every build.
   - opening: 35%. It is the noisiest: it depends on machine load, and other agents run on it.
   - typing: 30%. It catches a new cost of about 4 ms per key, the size of one more render
     of the whole list.
   - memory: 15%. The demo draws random data and garbage collection is not exact.
   - bundle: 2%. No noise; the slack only lets a small change through. Growing more than that
     requires raising the reference in the PR, with the reason.

   `--descer` writes the measured value when it is below the reference. A lucky median
   can tighten the ratchet; the percentage slack covers that, and whoever needs to raises the reference by hand, with
   a reason.
4. **In the CI loop** (updated on 12/18/2026, #747). Before, the measurement only ran by hand.
   - **Bundle in the gates and on every PR.** `bun run prova --bundle` builds only the web and compares
     `bundle-bytes` and `bundle-gzip-bytes`, in about 7 s. It is the `bundle` gate of `broto.json` and the job
     `tamanho do bundle` of `ci.yml`. The runner gives the same number as the local machine, byte for byte.
     At entry, main was already 5% above the reference because of product PRs (voice, news,
     housekeeping, connectors); the reference went up to 1,620,244 bytes (469,213 gzipped).
   - **Performance and piloting in `provas.yml`**, in the job `desempenho e pilotagem`: on PRs that touch
     the web or the measurement itself, every night and by hand. It runs `--desempenho --ambiente ci` and then
     `--pilotar` on the functions of the every-PR proof, and stores `desempenho.json` and `pilotagem.json`
     in the artifact `desempenho`. Rounds requested by hand do not cancel each other.
   - **Per-environment reference in the same file.** `ambientes.<nome>` in `broto.desempenho.json`
     has `medidas` (only those that change; the rest uses the root's) and `aviso`. `--ambiente ci` uses these
     references, and `--descer --ambiente ci` lowers only the environment's. The root is still the local
     machine. One file because it is the same ratchet, with the same trust (0092), and whoever
     raises a reference sees the other in the same diff. To record the runner's: run the workflow by hand
     a few times, read the medians in the artifact and write them in the PR, with the reason.
   - **Runner numbers** (ubuntu-latest, 4 cores; six rounds of 5): opening from 670 to 898 ms
     (28%), typing from 15.7 to 16.3 ms (4%), memory from 14.05 to 14.61 MB (4%). References:
     opening 815 ms with 50% slack, typing 16.2 ms with 25%, memory 14.6 MB with 15%.
   - **It starts as a warning** (`aviso: true`): opening on the runner is too noisy to fail a
     PR. Getting worse beyond the slack becomes a warning on the PR (`::warning`), and the job passes. Piloting is not
     timing and already fails the job. After about two weeks of nightly rounds with no false alarm, the
     `aviso` goes away and the job can become a required check.
   - On the local machine nothing changes: without `--ambiente`, the root reference applies.

5. **Per-function piloting on the map.** Each function can have `pilotagem`:
   - `comoChegar`: the path from the point of view of whoever uses it ("Settings on the left bar",
     "Identity");
   - `partida`: the route where it starts (default `/`);
   - `passos`: `clicar`, `digitar` (with `em`), `tecla` (Enter, Escape, Tab and the arrows), `esperar` and
     `retrato`. The target is one of `papel` (with `nome`, the accessible name), `rotulo`
     (aria-label, placeholder, title or label), `acao` (the `data-acao` attribute) or `texto`. No CSS
     selector nor wait in milliseconds: after each step the screen settles;
   - `efeito`: `oQue` says what is seen, `rota` and `ver` check it.

   `validaMapa` checks the format. The functions in `provas.funcoes` already have piloting, and a test
   demands it. `bun run prova --funcao <id> --pilotar` clicks with a real mouse, types with
   real keys, writes the snapshots to `prova/pilotagem/` and the result to
   `prova/pilotagem.json`; it exits 1 if a step fails, if the effect does not appear or if the console gave an
   error. No screen needed `data-acao`: the accessible names were enough. In the demo the route
   stays in memory, and the router now writes the route to `data-rota` on `<html>` so the pilot
   can check it.

## Consequences

- The same pilot serves the person, the agent and CI. An agent that is going to check a function reads the
  map's piloting and runs the command, instead of discovering the screen.
- The numbers of this version: opening 997 ms, typing 14.6 ms per key, memory 13.9 MB, bundle
  1,542,250 bytes (444,781 gzipped). The 14.6 ms per key in a conversation of 100 messages already
  point to an improvement target.
- The measured opening is the demo's, in a single file, with the server in memory: it compares one
  version with another, not with the app actually served.
- A new screen can get piloting in the same PR; a screen in the every-PR proof must have it.
- The demo does not bring Broto's hats: in a single file, opened by `file://`, they would have to
  go inside the HTML (from 1.78 to 2.45 MB, about 100 ms more on opening and 0.5 MB of memory). The
  demo's `fetch` answers that there is no hat, and Broto appears without it, with no console
  error.
- The proof with a server (`provas.iniciar`) probes the address until it answers, instead of waiting a
  fixed time.
