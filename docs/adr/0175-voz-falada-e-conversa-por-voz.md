# 0175. Spoken voice and voice conversation

Date: 2026-12-17 · Status: accepted (extends ADR 0131)

## Context

Broto turns speech into text (ADR 0131, live dictation), but never speaks. Talking to an agent by
voice, hands free, needs both ends and a way to take turns without waiting for the whole answer.

## Decision

- **Spoken voice on this server:** Supertonic 3 (145 MB, 31 languages, Portuguese included) runs on the
  same sherpa-onnx as dictation, downloaded the same way (pinned revision and hash, nothing in the
  repository or the image). It leaves memory after 10 idle minutes.
- **Route `POST /w/:ws/voz/fala`:** returns WAV. The text first goes through a cleanup: no code
  blocks, links, tables or bullet markers. Up to 1,200 characters per request, one speech at a time on
  the server (the queue is the same as for transcription). `rapido` uses fewer steps, so the first
  sentence comes out sooner.
- **The local model routes** move from `app.ts` to `rotas/voz.ts`, which receives the `VozLocal`
  through the context.
- **Voice conversation on screen, without a real-time model:**
  - The end of the turn is measured in the browser, by microphone volume, with an adjusting noise
    floor. Speech starts at 240 ms above the floor and the turn ends after 1.5 s of silence.
  - The recording becomes WAV and goes through the workspace's voice engine. The text goes into the
    conversation as the person's message.
  - The agent's answer is cut into sentences. The first one comes out short and fast, and the next is
    already requested while the current one plays.
  - Speaking over it pauses the answer.
  - Holding the space bar also works to speak.
- The voice conversation bar sits at the top of the conversation, with a single place to leave.

## Consequences

- A short sentence takes about 1 to 2 s to start playing with the model already loaded (measured on a
  Mac with 8 busy cores). On a small VPS, more.
- Another 145 MB on disk and a slice of memory while voice is in use.
- Real-time cloud voice (speech to speech) is left for later, as an option, without removing local
  mode.
