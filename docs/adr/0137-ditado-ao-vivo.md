# 0137. Live dictation: speech cut at the pauses, text arriving while you speak

Date: 2026-12-16 · Status: accepted (extends ADR 0134)

## Context

ADR 0134 brought per-chunk dictation: the person spoke, tapped finish and only then saw the text. With long speech, they could not tell whether they were being understood, and waited for the whole transcription at the end. The models we use (Parakeet TDT v3, Whisper, the OpenAI-compatible APIs) transcribe finished audio, not a continuous stream; streaming models for Portuguese are few and worse.

## Decision

1. **The browser cuts speech at the pauses.** The microphone stays open (Web Audio, with AudioWorklet and, without it, the old processor), the sound is brought to 16 kHz and a slicer decides by energy, against the background noise it tracks itself, where there is speech. Each 0.7 s pause closes a chunk; continuous speech past 20 s is cut at the quietest point of the last 5 s. Silence without speech does not become a chunk.
2. **Each chunk goes to the same dictation route** (`POST /voz/transcreve`, 16 kHz mono WAV), one at a time and in order. The server does not change: live mode is just the screen sending smaller pieces.
3. **Provisional text only with the model on the server itself.** With a local engine, the chunk in progress is transcribed again every second as it grows, and appears in the field until its final text arrives. On an API, each request costs money, so the text comes in at each pause. The voice status (`GET /voz`) says `local` so the screen knows.
4. **The text appears in the field while the person speaks,** where the cursor was, and the field stays read-only until it ends. Enter finishes, Esc cancels and gives the field back as it was. The time, cancel and finish sit beside the field.
5. **The voice message from the + menu does not change:** it records the whole audio, uploads it and transcribes it together.

## Consequences

- With Parakeet on a Mac CPU, speech becomes text in the field with under a second of delay; finishing is almost instant, because only the last chunk is missing.
- The model sees one chunk at a time, without the context of the previous ones. In practice it barely matters, because the cut falls at the pauses; a proper name said right after a cut may come out spelled differently.
- Local provisional text redoes the open chunk, so a 20 s chunk may be transcribed about 20 times; with the model at 20 times real time, that is under a second of CPU each time, one transcription at a time on the server.
- Loud, constant noise that starts in the middle of dictation takes a while to be learned as background; until then the chunks close at the 20 s limit, without losing speech.
