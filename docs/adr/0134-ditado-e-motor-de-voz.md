# 0134. Dictation in the field and a chosen voice engine, with a local model on the server

Date: 2026-12-16 · Status: accepted (extends ADR 0077)

## Context

ADR 0077 brought the voice message: the microphone only appeared with an empty field, recorded and sent the audio right away. To write by speaking, people wanted to see the text in the field, fix it and only then send it, in any conversation. Transcription depended on an OpenAI or Groq account, or on a Whisper server the team set up separately. Open models such as Parakeet TDT v3 transcribe Portuguese well and run on the CPU.

## Decision

1. **The microphone dictates into the field.** It is always visible, with or without text. While recording, it shows "Listening" and the time; when done, the text lands where the cursor was and the person reviews it before sending. Up to 5 minutes per dictation. The voice message with the audio moved to the + menu.
2. **Dictation audio goes as 16 kHz mono WAV.** The browser decodes its own recording and resamples it (Web Audio). Five minutes fit in the 10 MB limit of a request, and every engine reads WAV.
3. **One voice engine per workspace,** in Settings › AI and usage › Voice, chosen by whoever manages the AI keys:
   - **on this server, free:** Parakeet TDT v3 (25 European languages, the default) or Whisper Small (almost 100 languages, slower);
   - **an AI account the team already added** (OpenAI or compatible, except OpenRouter), with its key;
   - **a voice-only key** (OpenAI, Groq or a compatible team service), encrypted in the `VOZ_API_KEY` secret;
   - **automatic,** the previous behavior: `VOZ_*` secrets or the OpenAI or Groq account.
4. **The local model runs on the server itself, with sherpa-onnx.** No dependency in `package.json`: the first time, the server downloads the platform's native binary (from npm, pinned version and sha512) and the model files (from Hugging Face, pinned revision and sha256) into the data folder. A file that does not match is deleted. That way the same path works in Docker, in the source code and in the compiled desktop app executable, which ships without `node_modules`.
5. **The model loads when someone dictates and leaves memory after 10 idle minutes.** Loading and transcribing are asynchronous and do not block the server; one transcription at a time.
6. **The voice message reuses dictation.** The screen uploads the audio and transcribes in parallel, and sends the text along (`voz.transcricao`). Without that text, the server tries as before; the local model only reads WAV, so in that case there is no transcription.

## Consequences

- The first local use downloads about 700 MB (Parakeet) or 410 MB (Whisper Small) plus about 40 MB for the binary. With the model loaded, the server uses about 1 GB more memory.
- Platforms without a sherpa-onnx binary (FreeBSD, for example) do not offer local mode.
- Dictation is per chunk, not live: the text appears when the person finishes speaking. On a Mac CPU, 6 seconds of speech become text in about 0.2 s.
- The native mobile app does not have the microphone yet; it is left for later.
- Licenses: sherpa-onnx (Apache-2.0), Parakeet TDT v3 (CC-BY-4.0), Whisper (MIT). None ships in the repository; the server downloads them on the spot.
