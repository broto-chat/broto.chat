# 0077. Voice messages

- Status: accepted
- Date: 2026-12-15
- Related: 0068 (attachments)

## Context

On a phone with busy hands, talking is faster than typing. Agents read text, and the app had no way
to record.

## Decision

1. **The message is the audio, and the agent reads what was said.**
   - The audio goes as an attachment (ADR 0068), marked with `voz: { duracaoMs, transcrita }`.
   - The message text is the transcript. This way mentions, routing, search and history work as in
     any message.
   - The conversation shows a player, with "Voice message · 0:12" and the text that was said.
2. **Transcription in the OpenAI format** (`/audio/transcriptions`), which is also the format of
   Groq and of local Whisper servers. The engine is chosen like this:
   - the voice's own, if there is one (`VOZ_URL`, `VOZ_API_KEY`, `VOZ_MODELO`, among the workspace
     secrets or in the environment);
   - otherwise, the OpenAI-compatible account the team already set up: OpenAI (`whisper-1`) or Groq
     (`whisper-large-v3-turbo`). OpenRouter does not transcribe.

   Agent and channel names go along as a hint, so the engine spells them right.
3. **The server transcribes on receipt, before saving the message,** with a 90 s deadline. With no
   engine, or if it fails, the message goes with the audio only (`transcrita: false`). The
   attachment line then tells the agent it could not listen and to ask in writing. Nothing that was
   said is lost.
4. **Recording in the input:**
   - with the input empty, the send button turns into a microphone;
   - while recording, the red dot, the time and "Cancel" appear;
   - sending uploads the audio and sends it;
   - the format is Opus in WebM (Chrome, Firefox) or MP4 (Safari), up to 10 minutes;
   - anything under 0.7 s is discarded.

## Consequences

- A workspace `VOZ_URL` is called by the server without the network protection that agents get,
  like provider keys. Whoever can set that address is whoever manages the AI keys.
- Transcription makes sending slower, by the engine's time. Transcribing while the person is still
  talking is left for later.
