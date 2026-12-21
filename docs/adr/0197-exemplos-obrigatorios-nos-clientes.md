# 0197. Mandatory examples in client projects too, from April 1, 2027

- Status: accepted
- Date: 2026-12-21
- Related: 0159 (shape of the code, item 4), 0196 (contract born in the client)

## Context

ADR 0159 made the examples (`casa` and `naoCasa`) mandatory in broto.chat and left a
transition in client projects: an old rule without examples keeps applying, and `verificar_projeto`
only warns. The deadline to end the transition was left for its own ADR. Since 0159, every new rule
is already born with examples (`adicionar_regra` requires them and runs the proof), and since 0196 so is a contract born
in a client. What remains are the rules written by hand before that.

## Decision

1. **Deadline: March 31, 2027, Brasília time.** Until the end of that day, a rule without examples is a
   warning. From April 1, 2027, `verificar_projeto` (and `verificar_pr`, which uses the same
   check) validates the contract with `exigeExemplos`: a rule without examples makes the contract invalid,
   the verification fails and the PR does not go out.
2. **The path until then.**
   - `adicionar_regra` already requires the examples and runs the proof before writing (0159).
   - The contract that is born already comes with the base rules, all with examples (0196).
   - Each `verificar_projeto` that finds a rule without examples lists which ones, shows the format and says
     the date the warning becomes a failure. The agent working on the project adds the examples in the same
     PR; since `broto.json` is a trust file (0092), the person approves.
3. **One date only, in the code.** `PRAZO_DOS_EXEMPLOS` and `exemplosObrigatorios(agora)` live in
   `packages/tipos/src/contrato.ts`. The engine receives the current time as a parameter of the verification, and
   the tests check both sides of the deadline without depending on the clock.

Why three months: it gives each active project several rounds of `verificar_projeto` with the warning, and the
fix is small (two lists per rule). More time only postpones the same fix; less would catch an idle
project with no warning at all.

## Consequences

- A client project that stays idle until after the deadline comes back with the contract failing. The message
  says which rule and what is missing, and the fix is in `broto.json`.
- `adicionar_regra` still reads an old contract without examples, so it does not block whoever wants to
  add a rule; the failure shows up in the verification.
- After the deadline, the rule holds the same in broto.chat and in clients, and the `exigeExemplos` option can
  become the default in its own PR.
