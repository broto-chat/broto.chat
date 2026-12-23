# 0070. Conversation background, each person's choice

- Status: accepted
- Date: 2026-12-15

## Context

People spend the day in conversations and want to make them their own, as in every chat app. Today
every conversation is the same plain surface.

## Decision

1. **Per person, in this browser.** The choice lives in `localStorage`, per workspace, like the
   theme. Nobody else sees it. There is one background for all conversations and, if the person
   wants, one of its own per conversation, which wins. Setting the choice back to "all
   conversations" removes the open conversation's own background.
2. **Five options:**
   - none (as it was);
   - dots (a grid of dots);
   - sprouts (the Broto flower repeated, almost faded);
   - sky (a gradient at the top and a little at the bottom);
   - color (a flat tone).
   All take the conversation's color: the agent's in a direct conversation, the workspace's (the
   accent, ADR 0066) in a channel.
3. **Legible:** each background stays between 6% and 22% of the color over the page, only behind
   the messages. With a background, the bubbles get the light shadow of the cards.
4. **Where to choose:** a palette button next to the conversation search opens the panel with the
   five swatches, already in the conversation's color, and "Applies to: all conversations or only
   this one".

## Consequences

- The background does not go to another device. Taking it along would require storing it on the
  server, which waits until someone asks.
- There is no background photo: it would require upload, storing and serving the file only to its
  owner.
