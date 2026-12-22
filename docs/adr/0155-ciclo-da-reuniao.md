# 0155. The meeting cycle: the call by the app that uses the microphone, ask once, and stop when it ends

Date: 2026-12-17 · Status: accepted

## Context

The notch invited the person to record when *the microphone* was in use for 20 s, without knowing which app used it. The result:

- dictation, Siri and screen recorders became "looks like a call";
- dismissing silenced all invitations for 30 min;
- there was no way to say "never for this app";
- recording only stopped by the person: a call that ended kept recording silence;
- the calendar reminder arrived only 1 min before, and a rescheduled event did not warn again.

## Decision

1. **The notch helper says which apps use the microphone.**
   - On macOS 14 or newer, it reads the CoreAudio processes with input on and climbs to the outermost `.app` (the Chrome helper counts as Chrome).
   - broto itself is not in the list.
   - While the microphone is on, it checks the list every 2 s.
   - The notch protocol gains `apps` in `microfone` (optional; without it, the old behavior applies).
2. **Invitation:**
   - after 15 s with a call app on the microphone;
   - the title carries the app name ("Looks like a call on zoom.us"), or that of the calendar event that starts up to 15 min before or after ("Are you in Daily?");
   - per app, at most once every 10 min;
   - dictation, assistants, screen recorders and audio editors never count (`NAO_SAO_CHAMADA`).
3. **"Don't ask for this app"** on the invitation, through the new output `ignorar`. The list stays in the app configuration, and This computer shows each app with "Ask again".
4. **Stop when the call ends:**
   - while recording, the call apps on the microphone are the meeting's;
   - if all release the microphone and do not come back within 5 s (a headset swap takes less than that), the notch asks "Did the meeting end?", with "Keep recording" and "Finish";
   - with no answer, it stops by itself in 30 s;
   - "Keep recording" does not ask again in that recording;
   - without the notch or on a macOS without the app list, nothing stops by itself.
5. **The calendar reminder arrives 5 min before**, and the "dismissed" key is the event with its time: a rescheduled event warns again.

## Consequences

- The question "Did the meeting end?" only exists with the notch on. Without it, recording stops by the person, as before.
- The notch protocol stays at version 1: the new fields are optional and the reason `fim` is new. An old app with a new helper ignores the list.
