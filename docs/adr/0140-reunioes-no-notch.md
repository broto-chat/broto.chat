# 0140. Meetings in the notch: recording, invitation to record, identified call and notes ready

Date: 2026-12-17 · Status: accepted (extends ADRs 0039, 0138 and 0139)

## Context

Meetings (ADR 0138) and the calendar (ADR 0139) lived only on the broto page. During a call, the person is in the call window, not in broto: the Mac notch is where they look without leaving what they are doing. Tools like Granola show there that they are recording, announce the calendar meeting and notice when a call has started.

## Decision

1. **The notch shows the meeting, the page does the recording.** The microphone and the call sound stay on the broto page (ADR 0138). The page tells the app the state (`broto:reuniao:estado`: recording, finishing or writing the notes, the title, the time, the volume, whether the call sound arrives, the last three lines and whether the page itself is using the microphone); the app checks it against the protocol format and passes it to the helper. The audio and the full text never go to the notch.
2. **Notch protocol, version 1, with new messages** on both sides (TypeScript and Swift, with examples in `v1.json`): `reuniao` and `convite` (app → helper); `gravar`, `terminar`, `abrirReuniao`, `dispensar` and `microfone` (helper → app). An extra or out-of-limit field drops the message, like the others.
3. **The views:**
   - collapsed while recording: the red dot and the little bars in place of the right hand, the time in place of "needs you"; while writing the notes, the gray dot and "notes…";
   - the open state gains the **Meeting** tab: while recording, the title, the time, the waves, the last lines (You and Others) and Open notes and Finish; with no recording, "Record meeting";
   - **invitation** (the calendar meeting that is about to start, or the identified call): a notice that stays until the person decides; on hover, the Meeting tab with Join and record, Just record (or Record) and Not now;
   - **notes ready**: the 3 s notice from the right hand.
4. **Calendar meeting:** the server's `reuniao-comecando` notice reaches the app through the same event stream as the notch and becomes an invitation, which disappears 10 minutes after the start. Once dismissed, it does not come back.
5. **Identified call:** the helper listens, through CoreAudio, to whether the default microphone is in use by some app (without opening the microphone or asking for permission) and tells the app. On for 20 s, with broto neither recording nor using the microphone (dictation, voice message), it becomes the "Looks like a call" invitation. When it turns off, the invitation goes away. Once dismissed, broto does not ask again for 30 minutes.
6. **Recording from the notch is one tap from the person:** the app runs the action in the page with `executeJavaScript(..., userGesture)`, because the browser only releases the call sound with a gesture. "Join and record" opens the call link through the app (`https` only). With no window, the app opens one and waits for the page to be ready.
7. Outside the Mac, the TypeScript helper (`notchAjudante.ts`) does the same with the same page; there is just no call detection.

## Consequences

- The notch only follows the calendar with the notch turned on (the event stream is its own); the page's "about to start" banner still works without it.
- Call detection does not know which app uses the microphone: an audio recording app running for 20 s also triggers an invitation. "Not now" silences it for half an hour.
- The page sends the state about 8 times per second while recording (the bars' volume); it is a small line each time.

## Addendum (2026-12-19): notch settings on the page

- In This computer, the person chooses which screens the notch appears on (with no choice, all of them) and
  the size. The notch comes on by default when the app ships with the helper.
- The person can ask the notch not to invite them to record for an app. The page only removes apps from that
  list (ask again), never adds: adding happens only through the invitation itself.
