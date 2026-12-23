# 0205. Settings: AI in one place, Appearance under You, and an empty AI accounts screen with a single neutral action

Date: 2026-12-23 · Status: accepted · Replaces the group layout of [0142](0142-configuracoes-organizadas.md)

## Context

ADR 0142 split Settings by owner (You, Workspace, Agents). In use, three things stayed scattered. Anything about AI was spread over "Connect to Claude" (You), "AI and usage" (Agents) and voice, so there was no single place to add an AI. The theme sat under "Your account" instead of having its own entry. The empty state of AI accounts offered competing actions, one of them in gold, which is reserved for the Broto and for what needs the person.

## Decision

1. **AI lives in one entry, Agents › AI, with four tabs:** AI accounts, Connect to Claude, Voice and Usage. Each tab keeps the same structure in both themes. The old addresses of the moved sections still work.
2. **Appearance is its own entry under You,** with one header and the theme picker as an own component.
3. **The empty AI accounts screen says "No account yet", one line of help and a single neutral "Add account" button.** No gold on a common button.
4. **In Behavior, the Autonomy row keeps its chevron on the same line as the value.**
5. **The search index follows the new places,** so "claude", "voice" and "theme" lead to the right tab. A test covers it.

The rest of 0142 (three groups, Overview, search, undo on workspace changes, confirmation that says what is lost, bulk invites) stays as decided.

## Consequences

- Whoever looked for "Connect to Claude" under You finds it as a tab of AI; the search and the old address lead there.
- A new AI feature has one obvious place to grow.
- `docs/mapa-de-funcoes.json` names the new entries, and the proofs run on them.
