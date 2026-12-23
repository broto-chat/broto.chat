# 0127. The logo with the name is the peeking Broto next to "broto.chat", with the dot shaped like a Broto

Date: 2026-12-16 · Status: accepted (complements ADR 0125)

## Context

The repository had no logo with the name. The app icon is already the peeking Broto (ADR 0125). What was missing was the mark for the README, the site and the materials.

## Decision

- **Icon:** the same as the apps, with the tilted Broto peeking from under the plate.
- **Name:** "broto.chat" in Inter weight 500, the product's font, with the letters a bit closer together. "broto" stands out and "chat" is in a more muted gray.
- **The dot is the Broto:** the six-petal flower, small, in the mascot's gold.
- **Two versions:** `docs/marca/broto-chat-escuro.svg` (light text, for a dark background) and `docs/marca/broto-chat-claro.svg` (dark text and deeper gold, for a light background). The text is in outlines, so it does not depend on an installed font.
- **In the README,** the right version shows up according to the GitHub theme.

## Consequences

- Icon and name tell the same story: the Broto appears in the icon and again in the dot.
- Changing the app icon means redoing both logo files.
