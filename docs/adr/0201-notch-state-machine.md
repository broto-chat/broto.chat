# 0201. The notch as an explicit, tested state machine

- Status: accepted
- Date: 2026-12-21
- Related: 0039 (notch helper in Swift), 0087 (project contract), 0105 (live notch), 0132 (ask field),
  0140 (meetings in the notch), 0155 (meeting lifecycle)

## Context

What the notch shows (collapsed, notice or open, and which tab) was decided by flags spread over
`Ajudante`: `abertoPelaPessoa`, `avisoAtivo`, `aba`, `digitando`, `temTexto`, plus whether a meeting
or an invitation exists. Each method changed some of them in place. Events come from several
sources at once: the person (mouse, tabs, the text field, the invitation buttons), the app (server
reactions, invitations from the calendar), the meeting recorder and the notice timer. Example tests
cover the paths someone thought of, not the combinations.

## Decision

1. **One pure function.** `Sources/NotchPonte/Estados.swift` holds `EstadoNotch` (seven booleans and
   the tab), `EventoNotch` and `transicao(estado, evento) -> estado`. `Ajudante` keeps its public API
   but every change to those flags goes through `transicao`; the view (`vista`) is derived from the
   state, never stored. Payloads (the meeting, the invitation, the reaction text) stay in `Ajudante`
   and follow the state.
2. **Invariants.** A state is valid when the text field is empty and unfocused while the notch is not
   open, and there is never a meeting being recorded and an invitation at the same time.
3. **Tests that walk the table** (`Tests/NotchPonteTests/EstadosTests.swift`):
   - the states reachable from the initial one are exactly the 90 valid states (none unreachable,
     none invalid);
   - every event applied to every valid state gives a valid state, every event changes some state,
     and applying an event twice is the same as once;
   - every source (person, app, meeting, clock) has an event;
   - 400 seeded random sequences of up to 60 events drive the real `Ajudante` through its protocol
     lines and actions, and after each step its state equals the pure model, the meeting and the
     invitation match the state, and the motion view equals the derived view;
   - the diagrams below are parsed and must equal the transitions computed from `transicao`,
     projected on the view and on the tab (self loops left out).

## Events

| Event | Source | Effect |
| --- | --- | --- |
| `mouseEntra`, `mouseSai` | person | open or collapse; collapsing clears the text field |
| `reacao` | app | the 3 s notice starts |
| `fimDoAviso` | clock | the notice ends (a stale timer is ignored by `Ajudante` before the event) |
| `aba_pede`, `aba_conversa`, `aba_reuniao` | person | the page switched tabs |
| `entraNoCampo`, `saiDoCampo` | person | focus in the text field, only while open |
| `campoComTexto`, `campoVazio` | person | the field has text, only while open |
| `falou` | person | a message to the right hand was accepted: conversation tab, field emptied |
| `reuniaoGravando`, `reuniaoAcabou` | meeting | recording starts (invitation answered, meeting tab) or ends |
| `conviteChega`, `conviteSai` | app | an invitation to record, ignored while recording |
| `conviteAtendido` | person | record, dismiss or ignore the invitation |

## View

```mermaid
stateDiagram-v2
  [*] --> recolhido
  recolhido --> aberto: mouseEntra
  recolhido --> aviso: reacao
  recolhido --> aviso: conviteChega
  aviso --> aberto: mouseEntra
  aviso --> recolhido: fimDoAviso
  aviso --> recolhido: conviteSai
  aviso --> recolhido: conviteAtendido
  aviso --> recolhido: reuniaoGravando
  aberto --> recolhido: mouseSai
  aberto --> aviso: mouseSai
```

## Tab

```mermaid
stateDiagram-v2
  [*] --> pede
  pede --> conversa: aba_conversa
  pede --> conversa: falou
  pede --> reuniao: aba_reuniao
  pede --> reuniao: conviteChega
  pede --> reuniao: reuniaoGravando
  conversa --> pede: aba_pede
  conversa --> reuniao: aba_reuniao
  conversa --> reuniao: conviteChega
  conversa --> reuniao: reuniaoGravando
  reuniao --> pede: aba_pede
  reuniao --> pede: reuniaoAcabou
  reuniao --> conversa: aba_conversa
  reuniao --> conversa: falou
```

## Consequences

- A new flag or event changes `transicao` and the diagrams together, or the test fails.
- The behaviour is the same as before: the refactor only moved the rules into one function, and the
  random sequences compare the real `Ajudante` with it.
- This is the step before formal verification: the table is small (90 states, 17 events) and
  exhaustive tests already cover it.
