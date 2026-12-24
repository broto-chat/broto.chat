# 0094. Version explorer: an agent uses the app like a person and opens what breaks

- Status: accepted
- Date: 2026-12-15
- Related: 0088 (map and proofs), 0090 (proofs on the task), 0092 (confidence levels)

## Context

An automated test checks what someone remembered to write. What slips through shows up when a person
uses the app: a click that breaks, a screen that errors on the phone, the forgotten dark theme. With
many agents delivering every day, someone needs to use the app on every version, and that someone can
be an agent, as long as the fix loop is already reliable.

## Decision

1. **A single explorer** (`packages/motor/src/explorador.ts`): opens each function of the map in a
   headless Chrome, takes the four screenshots and, with clicks, presses what can be pressed on the
   screen, one thing at a time, reloading between each. It collects exceptions and console errors
   from each click. It never clicks what deletes, pays, sends, publishes or logs out. It uses only
   what Bun and Node 22 have.
2. **The same code serves everyone**: `bun run prova` (with `--cliques N` to explore) in broto.chat,
   and the `explorar_app` tool in the clients' projects. The server bundles the explorer into a
   JavaScript file and takes it to the agent's folder, where it runs with `bun` or `node`.
3. **`explorar_app`** reads the map and the proofs from `broto.json`: address, how to build and how to
   start the app. It runs everything, returns the functions with errors per screen and, in a task,
   attaches the screenshots with errors as proofs. The description says to point only at test or demo
   and, for each problem: task, `preparar_copia`, fix the cause, `verificar_projeto` and
   `anexar_prova`.
4. **The agent templates bring the structure**:
   - the Dev works on its own copy, tests first, verifies before the PR, attaches proof and turns a
     correction into a rule;
   - the QA explores each version and sends back a task without proof.

   A routine triggered by a new version (deploy or release webhook) calling the QA closes the loop.

## Consequences

- Exploring clicks real things: in production, even without the dangerous verbs, it can change data.
  That is why the address comes from the contract, which points to test or demo.
- In broto.chat, the nightly explorer now clicks up to 3 things per screen
  (`bun run prova --todas --cliques 3`).

## Note: how the explorer runs

Clicks happen once per function, on the desktop and in the light theme; the other screenshots do not
click. On GitHub CI and as root, Chrome does not open with the system sandbox, so there is an option
to open without it (and as root it applies on its own). The conversation with Chrome goes over
`--remote-debugging-pipe`, never over a port: the debugging port asks for no credential, and another
user of the computer would read the open page.
