# 0009. The interface in the Local Manager mold

- Status: superseded by [0026](0026-identidade-visual-propria.md)
- Date: 2026-12-10

## Context

The first interface mixed dashboard screens (tables, tabs, loose cards) and was far from what
people already know from agent managers. Local Manager is the product's main reference and
has a mold that works: dark frame, tabs, page rail, conversation list
with preview, conversation in bubbles and the agent configured in a side panel.

Local Manager's code is licensed under PolyForm Noncommercial, which does not allow commercial use;
broto.chat is AGPL and can be used commercially. So none of its code or files
comes in here.

## Decision

- We rebuild the shell and the main screens **with our own code**, reproducing Local Manager's layout and
  behavior, checked side by side with its Storybook running locally.
- New tokens in `packages/tokens`: neutral graphite (`moldura`, `fundo`, `superficie`,
  `elevada`, `bolha`) and blue `acento` for what the person writes and chooses. Gold stays with the
  Broto and with what needs you.
- `molde.css` holds the shell, the list, the conversation, the panel and the pages with navigation; the old
  screens inherit the tokens until they are redone.
- A team chat reference project (same license as ours) remains only a reference, with no code copied.

## Consequences

The next step is to replace what belongs to Local Manager with what is ours (the Broto is already the avatar; colors,
texts and details of the mold may change). The list now needs the last message of each
conversation: `conversasDe` returns `previa`, and real time updates it.
