# 0139. Meetings follow each person's Google Calendar and notify on time, with record in one tap

Date: 2026-12-16 · Status: accepted (extends ADR 0138)

## Context

With transcribed meetings (ADR 0138), what was missing was what makes people remember to record: knowing the meeting has started. Tools like Granola follow the calendar and offer to record on the spot, already with the meeting's name and who was invited. Most teams use Google Calendar.

## Decision

1. **Each person connects their own calendar**, in Meetings, through the Google account: OAuth with PKCE, read-only access to events (`calendar.events.readonly`) and the email. The `state` is valid once, for 10 minutes, and only comes back through the browser that asked (a cookie tied to it). The refresh key is stored encrypted in the workspace vault, with a per-person name (`agenda-google:<pessoa>`), read only by that name: no agent can reach it. Disconnecting revokes it at Google and deletes the key.
2. **The Google app belongs to the server**: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, with the callback at `PUBLIC_URL/api/agenda/google/volta`. Without them, the calendar simply does not appear.
3. **The screen shows the next 24 hours**, with "Join and record" (opens the call and records) or "Record", and "Open" on those that already have a recorded meeting. Events are cached for 2 minutes on the server.
4. **On time, a notice.** Every 30 s the server checks the connected calendars and, from 5 minutes before to 5 minutes after the start (at first it was 1 minute before; see the note), notifies once per real meeting: with a time, no decline and with a call link or another invited person. The notice goes only to whoever owns the calendar (SSE): in the app, a banner at the top with "Join and record" and "Just record"; when out of focus, a system notification.
5. **Recording is always one tap from the person.** The browser only releases the call sound with a gesture, so broto does not start on its own; and the call sound is requested first of all, even before opening the call window, which would use up the gesture.
6. **A meeting recorded from an event carries its title, link and participants**, which go into the summary request.

## Consequences

- Each server needs its own OAuth app in Google Cloud. Until the app goes through Google's verification, the consent screen warns that the app is unverified and accepts up to 100 test users.
- Outlook and other calendars are left for later; the event already stores the provider.
- The notice depends on the app or the tab being open: without broto open, the meeting passes with no notice.
- The Mac notch does not show the meeting notice yet. (Update 2026-12-21: it does since ADR 0140; the `reuniao-comecando` notice becomes an invitation in the notch.)

## Notes

- The refresh key only comes when the request carries `access_type=offline` and `prompt=consent`; without consenting again, Google does not send it on a second connection.
- The account email comes from the `id_token` without checking the signature: it arrives in the code exchange response, straight from Google over TLS, and only serves to show which account is connected.
- The events read go from the server's midnight to 24 hours ahead.
- Asking which workspace a `state` belongs to (so the callback knows where to show the error) does not use it up; only the code exchange does.
- The meeting notice now starts 5 minutes before the start (`AVISO_REUNIAO_ANTES_MS`), not 1 minute, with the meeting cycle (ADR 0155, #717); the end is still 5 minutes after. Item 4 of the decision was corrected on 2026-12-21 to say the same.
