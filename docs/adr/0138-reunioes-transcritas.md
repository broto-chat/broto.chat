# 0138. Transcribed meetings: the app listens to the call, the transcript comes out live and the summary starts from the person's notes

Date: 2026-12-16 · Status: accepted (uses ADR 0134 and 0137)

## Context

The team wants, inside broto, what tools like Granola do: record the meeting with no bot on the call, see the transcript as it happens, write their own notes and, at the end, get a summary with decisions and next steps. broto already has the per-workspace voice engine (ADR 0134), the slicer that cuts speech at the pauses (ADR 0137), an Electron desktop app and the workspace AI.

## Decision

1. **A "Meetings" section**, per person: each meeting belongs only to whoever recorded it (list, page, real-time notices).
2. **Two sides, two sources.** The microphone is the person ("me"); the system sound is the rest of the call ("others"). Each source has its own slicer (0.6 s pause, chunk up to 15 s) and sends the chunks as 16 kHz WAV to `POST /reunioes/:id/trechos`, with the exact position in the recording. The server transcribes with the workspace's voice engine and stores it chunk by chunk, so the transcript survives a page reload.
3. **The call sound comes without a bot.** In the desktop app, Electron hands the system audio to the page (`setDisplayMediaRequestHandler` with `loopback`; on Mac 14.2+, the CoreAudio tap), without picking a screen; the video Chromium requires is discarded. In the browser, the person shares the call tab with audio. Without the call sound, it records only the microphone and says so.
4. **Echo discarded on the server.** Without headphones, the microphone repeats the speaker. A microphone chunk that overlaps in time with a system one and repeats most of its words is echo: only the system one is kept.
5. **The recording lives outside the screens.** You can navigate the app without stopping; a reminder leads back. Closing the page asks first. A chunk that fails is retried; a meeting over 4 hours stops on its own.
6. **The page is a sheet, not a panel.** While recording, the person sees the title, when it started, who was invited and a clean sheet for notes; the transcript is hidden behind a pill at the bottom (little bars that rise with the voice, the time and the finish button) and opens in a side panel, in bubbles: the person on one side, the call on the other.
7. **At the end, "AI notes" and "My notes".** In the AI notes, a line that came from one of the person's notes is highlighted and what the AI filled in is softer; on hover (or focus), the transcript line that supports it appears. Both are computed on the screen, by shared words, without asking the AI anything.
8. **Note templates** (general, daily, 1:1, customer conversation, interview, planning) change the sections the AI writes; switching the template rewrites them.
9. **Ask.** Below the meeting, a question bar with suggestions (tasks, follow-up email, what was left open) answers using the notes, the summary and the transcript; on the list, the same bar asks about recent meetings, from the summaries. Answers stay on the screen only. The notes go to a broto conversation or channel through the send menu.
10. **The summary starts from the person's notes.** When it ends, the workspace's main agent receives the notes, the transcript (with time and side) and the participants, and writes in markdown: opening, topics, decisions and next steps with an owner, plus a suggested title, which only replaces the automatic title. Without AI (demo), the notes and the lines go together, without inventing decisions. The summary can be edited and redone.

## Consequences

- On Mac, the system sound asks for the screen recording and system audio permissions, which only appear in the packaged, signed app; in development, it records only the microphone.
- "Others" is the whole call: the summary only names who spoke when the context makes it clear. Separating each participant is left for later.
- The meeting goes through the workspace's voice engine: with local Parakeet, nothing leaves the server; with an API, each chunk is a paid request.
- The calendar (Google) and the notice at meeting time come in a following step, linking the meeting to the event and the participants (the `evento` field already exists).
