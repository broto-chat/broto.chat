# 0115. Minimalist mobile app, no tabs

Date: 2026-12-16 · Status: accepted (supersedes the navigation and part of the visuals of ADR 0114)

## Context

The first native design (ADR 0114) put five tabs at the bottom and lists that looked like Settings. For someone who opens the app to talk to the agents, the main screen is the conversation list; Inbox, Agents and Tasks are pages you visit. Five tabs take the bottom of the screen and split attention; what needs you already has a fixed place at the top.

## Decision

- No tab bar. The start is the conversation list: large title drawn in the content (caption with the team), the agents on top as 70 faces with the name underneath (whoever is working or waiting first), the recent conversations and the search in a glass capsule at the bottom of the screen, where the finger reaches, filtering in place.
- Top with two round glass buttons: the menu (drawer) on the left and the Inbox on the right, with an amber dot when something is waiting for you. The bar background and the small title only appear after the large title passes under it (200 ms, 4 points up).
- Drawer on the left with the team, Conversations, Inbox, Agents and Tasks (amber counts on what is waiting for you) and the person with Settings at the bottom.
- Inbox, Agents and Tasks are pages with the same large title and the glass back button. Settings, the agent profile and the task open as system sheets (85% of the screen, with the handle), in groups with 16 corners and titles without caps; from the profile, Chat swaps the sheet for the conversation.
- Conversation row: 60 face with the badge on the edge (red unread count, or an amber dot when the agent is waiting for you, with a ring in the background color), name and role on the same line (the role gives up space), time on the right, the last message or what the agent is doing now underneath. No dividers.
- Conversation: top with back, a glass pill in the center with the Broto, the name and the state (opens the profile) and the more button; bubbles with 22 corners that join by author; the message field is a glass card with 24 corners floating at the bottom, with a round send button that grows when there is text.
- Motion: whatever is touched sinks on the spring and comes back, with a light vibration tap; rows enter rising 8 points, one after the other; my message enters rising 12 points in 240 ms, the reply appears in 220 ms; the badge grows on arrival; the drawer slides in 280 ms. The Broto breathes and blinks when waiting for you, and breathes faster when working. Everything respects the system's "reduce motion".
- Glass: the system blur on iPhone (expo-blur) and solid gray controls on Android, with no shadow or shine.
- System font (SF Pro, Roboto). The web's Inter requires a license (OFL) that is not yet on the project's list; it comes in once that is accepted.

## Consequences

- The bottom of the screen is left for search and the message field, which is where the thumb works.
- A new page comes in through the drawer, not through a tab.
