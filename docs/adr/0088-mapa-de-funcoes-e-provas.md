# 0088. Function map and proofs: review looks at the running screen

- Status: accepted
- Date: 2026-12-15
- Related: 0087 (project contract)

## Context

With many agents, nobody reviews every screen diff. The agent also needs a vocabulary shared with
people: "the thing on the left bar" helps nobody. And you only know a screen works by opening the
screen.

In the first round of proofs, the direct conversation went into an infinite render loop whenever the
inbox had not loaded yet. The cause was a state selector that returned a new list on every read. No
test or review had caught it.

## Decision

1. **Function map** in `docs/mapa-de-funcoes.json`: each function with id, name, concrete route and
   what the person does there. `broto.json` points to it (`mapa`). A test checks that every route in
   the map opens a shell screen and that every settings section and every agent tab is in the map.
2. **`bun run prova`** opens the screens in a headless Chrome, through Chrome's own debugging
   protocol, with no new dependency. For each function it takes four screenshots: light and dark,
   desktop (1440) and phone (400). It collects exceptions, `console.error` and the app's own
   resources that failed to load; a resource from another address (a web font) does not count. It
   exits with 1 if any screen had an error or did not open. Screenshots and `relatorio.json` stay in
   `prova/`. With no option, it proves the functions in `provas.funcoes` of `broto.json`; `--todas`
   proves the whole map, `--funcao <id>` only one (repeat for more), `--sem-construir` uses the
   build that already exists and `--cliques <n>` also clicks up to n things per screen, like a
   person. Chrome listens on 127.0.0.1, so the script puts that address in `NO_PROXY`: no proxy in
   the middle.
3. **The contract says how to open the app** (`provas`): `construir` (a build that finishes),
   `iniciar` (a server that keeps running), `endereco` with `{rota}`, `funcoes` for every PR's proof
   and `antesDeAbrir`, a JavaScript that runs before each screen. The same format serves a client's
   project with `http://localhost:3000{rota}`.
4. **In the demo**, `demo.html#/caixa` opens the workspace screen, and the sample agents and
   channels have fixed ids (`ag-seiva`, `cv-produto`, `cv-dm-ag-seiva`).
5. **On GitHub:** the `provas` workflow runs on PRs that touch the web and stores the screenshots as
   an artifact. Every night the explorer goes through all functions and, if it finds an error, opens
   or comments on the issue "Explorador da noite achou erro nas telas".
6. **The infinite loop became a rule**, `seletor-instavel`: `useEstado((e) => e.x ?? [])` is
   forbidden. The `?? []` goes outside the selector.

## Consequences

- A new screen enters the map in the same PR, or the map test fails.
- A screen PR carries the proofs: the workflow's artifact, or the screenshots from `bun run prova`
  attached.
- In the demo the 3D hat does not load (the model file does not ship with it). The explorer flags
  this on New agent until the demo carries the models.

## The proofs address (December 2026)

`provas.endereco` can only be the machine itself (`localhost`, `127.x` or `::1`, over http or
https, with no user or password) or a file inside the repository (relative path, without `..`). No
production, no other site, no absolute path, no space and no control character. An empty `funcoes`
means all, and whatever `iniciar` brings up is stopped at the end.
