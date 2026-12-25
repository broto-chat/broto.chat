# 0233. App notifications carry only a generic text

Date: 2026-12-25 · Status: accepted

## Context

The native app gets its notifications through the Expo push service (ADR 0113), which relays them to APNs and FCM. Unlike Web Push (ADR 0073), where the server encrypts the message for the device, this path has no end to end encryption: the service reads what we send. The title and first line of a notice can hold a command, a file path, an error or part of a message.

## Decision

What goes to the Expo service is the fixed title `broto.chat`, one sentence per kind of notice in the person's language, the path to open and the kind (used to group notices). No title, text, agent name or workspace content. Web Push and email do not change. This replaces the part of ADR 0113 that sent the same as Web Push.

The text is chosen inside the function that talks to the service, which does not read the notice title or text, so a new caller cannot leak them by mistake.

## Consequences

- The lock screen says what kind of thing is waiting, not what it is. The person opens the app to read it.
- The path holds internal ids of the workspace and the conversation, which mean nothing without a session.
- Encrypting for the device, so the text can come back, needs native code in the app and is left for later.
