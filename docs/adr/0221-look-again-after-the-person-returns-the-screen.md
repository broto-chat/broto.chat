# 0221. The agent looks again after the person returns the screen

- Status: accepted
- Date: 2026-12-24

## Context

A person can take over an agent's screen and give it back. The server records when that happened, but
actions the model planned from an older view of the page could still run on whatever the person left
there: a click or an Enter meant for one button can land on another.

## Decision

1. **The server blocks, the prompt does not ask.** Every action that changes the screen or the browser
   (mouse, keyboard, scroll, click, fill, typing from the vault, opening an address, restarting the
   browser) runs only if the model received a screenshot or a page read taken after the last return.
2. **"Received" means a later model response.** A read and an action requested in the same response do
   not count: the action was chosen before the model saw anything.
3. **A blocked action returns the new state.** It does not run, is recorded as failed, and answers with
   who used the screen, when, a fresh page read (as outside content) and a screenshot.
4. **Through the tool bridge the model proves it read.** A CLI brain calls tools inside a single run, so
   the engine cannot tell responses apart. After a return, the blocked answer or the read carries a new
   code, and screen actions must send it back.
5. **What was seen lives in memory, per machine, agent and conversation.** After a restart or eviction
   the answer is "not seen", so the worst case is one extra look.

## Consequences

- After a return, the first planned action costs one extra step.
- A new tool that changes the screen or the browser has to go through the same guard.
- The read and screenshot show what the person left on screen to the model, as any later look would.
  Values from the vault stay hidden by the existing rules.
- Terminal commands are not covered, even when they can drive the display.
