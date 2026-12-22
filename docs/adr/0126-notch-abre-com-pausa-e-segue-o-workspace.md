# 0126. The notch opens with a pause, follows the app's workspace and appears on every screen

Date: 2026-12-16 · Status: accepted (fixes ADRs 0123 and 0124)

## Context

On the first use on a Mac, the notch turned out badly to use:

- It opened on every pass of the mouse. With two screens, one above the other, the mouse crosses the notch all the time.
- Once open, it sometimes would not close anymore, even with the mouse far away. When opening on the conversation, the field took focus by itself, and focus in the field held the notch open. Waiting for the right hand's answer also held it.
- Switching workspace in the app did not switch the notch: it always showed the first workspace with a right hand.
- When the provider failed (usage limit, account out of credit), the notch stayed "thinking" for 3 minutes. The execution failed and posted only the error, with no text, and the notch only accepted an answer with text.
- The notch could only be turned on or off, and on the Mac it came on only on a screen with a notch.

## Decision

- **Opening takes a pause.** The mouse has to stay 0.3 s over the island for it to open. Leaving before that cancels. A click on the closed island opens it right away.
- **Only typed text holds the notch open.** With the field empty, the mouse leaving collapses it in 0.6 s, even with the field in focus or with the answer on its way. The answer keeps arriving and shows up the next time it opens. The page reports when the field has text (`texto {tem}`) and does not take focus by itself on opening.
- **The notch shows the workspace open in the app.** The app follows the window's address (`/w/<id>`) and tells the subscriber. The subscriber shows only that workspace: right hand, team, requests, executions, notices and conversation. With no window, it shows the first workspace with a right hand. Connections stay open on all of them, so the switch is instant. If the right hand changes, the notch conversation starts over.
- **The failure arrives right away.** If the speech execution fails, the notch waits up to 3 s for the message with the reason. A message with only the error part becomes the answer ("I couldn't answer: …"). If the reason does not arrive, or if the execution was stopped, the notch shows the usual error and offers the app.
- **One island per screen.** By default, the notch appears on every screen, on Mac and Windows, with or without a notch. Only the mouse's screen shows the open state. The others stay closed or show the notice, and only the open screen receives the keyboard.
- **Choosing the screens.** In settings, "Notch screens" offers "All" or "Choose", with a switch per screen. The app stores the choice (`notchTelas`, the system's screen number) and sends it to the helper through a new bridge message, `telas {ids}` (null means all). A choice with no screen turned on counts as all. Turning it off completely stays in the "Broto in the notch" setting.

## Consequences

- Moving the mouse across no longer opens the notch, and it does not get stuck open. The price is 0.3 s more to open with the mouse.
- With several screens, there is one panel per screen. Each has its own page, but the state is one.
- Executions, agents and requests keep each one's workspace. A request from another workspace does not become a notice in the notch.
- The Swift side only builds and tests on the macOS CI.
