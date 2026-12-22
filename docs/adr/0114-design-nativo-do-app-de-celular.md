# 0114. Native design of the mobile app

Date: 2026-12-16 · Status: accepted

## Context

The first screens of the mobile app (ADR 0112 and 0113) came out with sizes and spacing chosen screen by screen. An app that lives in your pocket is judged by how much it looks like the system itself: the large title that shrinks on scroll, the message lists, the grouped Settings, the bubbles that join together, the tab bar.

## Decision

- A kit of our own in `apps/mobile/src/ui`, and the screens built only with it:
  - `escala.ts` and `Texto`: the system text scale, the iPhone styles (HIG) and the Material 3 roles on Android (semibold becomes medium there), with a tone of the theme colors.
  - `ritmo.ts`: content 16 from the edges, spacing from the scale (4 to 32), a one-finger target (44 on iPhone, 48 on Android), a grouped row of 52 or 56 and a conversation row of 72 with a 40 face and a divider from 68.
  - `LinhaDeLista`, `Secao` and `LinhaAgrupada`, `Botao`, `BotaoSegurar`, `Vazio` (the Broto and a sentence) and `EsqueletoDeLista` (loading with the shape of the list, never a lone spinner).
  - `cabecalho.ts`: large title on the tab roots, with the system glass on iPhone, and back with just the arrow on pushed screens.
- Each tab is its own stack, for the large title and the shrink on scroll.
- Colors only from the tokens: unread in red (the tab badge), what is waiting for you in amber (card outline and badge), what I write in blue, the rest in graphite. Grouped lists with the page one tone off and the cards on top.
- Conversation in bubbles: consecutive messages from the same author join together (smaller inner corners), the face and time only on the last, the agent name only in a channel, a marker per day (Today, Yesterday, the weekday, the date), steps and deliveries as badges inside the bubble and the text field as a pill with send inside.
- Biome's raw text rule is turned off in `apps/mobile`: the text goes through `Texto`, which it does not recognize.

## Consequences

- A new screen comes out with the same rhythm without choosing a number; changing a measurement means changing the kit.
- In the browser (web export, used to check the screens), the large title becomes the ordinary title.
