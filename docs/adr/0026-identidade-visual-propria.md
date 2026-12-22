# 0026. Own visual identity

- Status: accepted
- Date: 2026-12-10
- Supersedes: [0009](0009-molde-do-gerenciador-local.md)

## Context

ADR 0009 rebuilt the interface on the Local Manager mold (dark frame, neutral graphite, the
person's bubble in blue) and already said the next step was to replace what was still from the
mold with what is ours. Issue #19 audited the interface and Duda delivered the spec with our own
tokens. From here on the reference is only for user experience; the look is broto.chat's.

## Decision

- **Warm paper.** The background and surfaces move from cold graphite to warm paper tones, with
  the dark theme as a variation of the same paper (not a neutral black). The values live only in
  `packages/tokens`.
- **The person's message is the main one.** What the person writes gets the conversation's
  emphasis (color and weight); the agents' messages stay on a neutral surface, without competing.
- **Accent only for focus.** The accent stops coloring bubbles and buttons in general and marks
  only focus, selection and the next step. Amber stays only for what waits on the person, and
  gold for Broto.
- **Our own components and texts.** No copied visual mold: own components on the tokens, text in
  Portuguese, short, without a long dash, and agent names as people's names.
- The layout and way of use (shell, page rail, conversation list, agent panel) stay as described
  in `docs/produto.md`; the identity changes, not the structure.
- No reference is cited by name in the interface.

## Consequences

- ADR 0009 becomes "superseded by 0026" (its text stays, only the status changes).
- The front end (chained issues from #19, for @dev2 and @dev5) only starts with the "approved
  design" and the front PR needs Duda's visual approval.
- `molde.css` and the tokens `moldura`, `fundo`, `superficie`, `elevada`, `bolha` and `acento`
  will be reviewed by the front issue; until then the current code stays valid.
- Contrast stays mandatory in both themes (AA on text), checked in the token tests.
