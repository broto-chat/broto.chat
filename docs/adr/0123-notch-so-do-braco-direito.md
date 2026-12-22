# 0123. The Mac notch belongs only to the right hand

Date: 16/12/2026 · Status: accepted (changes ADR 0039 and ADR 0105; implements ADR 0049)

## Context

The notch showed the whole team: the grid of little faces, each agent's pills, the execution of whoever was working and a notice for every delivery, failure or request. With 5 agents it was already confusing; with 50, it would become one notice after another. Approving was possible, but a question with options and a conversation with the right hand were not in the notch, and the notice appeared behind the Mac's camera.

## Decision

The notch now belongs to the right hand (the workspace's main agent, Seiva by default). The approved design is in the design prototype "Broto notch: right hand".

- **Collapsed:** the right hand on the left ear and the "needs you" count on the right, in gold. With 5 or 50 agents, the notch looks the same.
- **Notice:** only the right hand speaks, and the sentence sits just below the notch strip, never behind it. The island gains 52 pt of height during a notice. Any agent's reaction becomes a sentence from it ("Lia finished: …", "Rafael needs you: …"), at most one every 45 s. What arrives in the meantime waits and goes into the next notice, with the most important first (needs you, then failure, then delivery) and a count of the others ("+3 updates").
- **Open, "needs you" tab:** the same "needs you" as Home, one request at a time. An approval has Approve and Decline, with Open in app in place of Approve for high risk. A question shows the options, and the answer goes through the same route as the options card. Review, proposal and the rest have Open in app. On the right sits the queue, with a small Broto in the color of whoever is asking. Keys work with the panel in focus: 1 to 6 on questions, Y and N on approvals, Enter to open and Esc to close.
- **"All caught up":** a large field to ask the right hand for something. Send leads to the conversation.
- **Open, conversation tab:** the quick conversation from ADR 0049, with the last 6 lines of this session, kept only in the helper's memory. The fixed vault notice sits below the field.
- **Open strip:** the tabs to the left of the notch, "N working" and the close button on the right. The middle stays free for the camera.
- **Sizes:** the open state is 660 pt wide. The height is the strip's plus 4 pt, plus the card (200 pt on the "needs you" tab, 270 on the conversation), plus 10 pt. The collapsed ears are 44 pt.

### On the bridge (new types in `v: 1`, as in ADR 0049)

- `braco` (app → helper): name, color and how many are working.
- `pedidos` gains three optional fields: `tipo` (`aprovacao`, `pergunta` or `abrir`), `opcoes` (only on the question, up to 6) and `cor`.
- `responder` (helper → app): the question id and the option index. Valid once until `decisao` comes back, like allow.
- `falar` and `fala`: as in ADR 0049.
- The page sends the helper `aba` and `foco`, which do not go over the bridge. With `foco`, the panel becomes key only while the person is typing. While typing or waiting for the answer, the mouse leaving does not collapse the notch.

### The "looks like a secret" rule

The rule is `pareceSegredo` in `packages/tipos`, with the examples from `protocolo/v1.json` built in pieces. The app checks again before sending. The notch page has a copy only to disable the button and warn beforehand. It does not go to Swift, because the page is the one with the field and the app is the final barrier. The three old lists (`cerebro.ts`, `logSeguro.ts`, `motor/barra.ts`) stay where they are; merging the four is left for other work.

### Out of scope here

- The notch on Windows: same design, in an Electron window, in its own PR.
- The settings screen to choose another right hand for the notch: the main one of the first workspace that has one applies.

## Consequences

- With many agents, the notch stays calm: one Broto, one number and, once in a while, a sentence.
- Approving through the notch now really goes to the server (until now, any click only opened the app).
- The page is redone: the elements are born once and only change, so the field does not lose focus when a new scene arrives. The mascot's gestures, the gaze that follows the mouse and the movement according to energy stay. The grid, the pills and the execution thread are gone.
- Not yet seen on a real Mac: the Swift calculations have tests and the page was seen in a headless browser. CI builds and tests the Swift on macOS.
