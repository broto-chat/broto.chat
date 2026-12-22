# 0151. Meeting transcription: chunks at natural pauses, context, invented phrases removed, word-by-word echo and redo later

Date: 2026-12-17 · Status: accepted

## Context

Before, meeting transcription had five problems:

- Each side was cut at every 600 ms pause, with a maximum of 15 s. The result was short chunks with no context, cut words and more errors from the speech engine.
- Each chunk was transcribed alone, without knowing what came before.
- On silence and music, Whisper invents phrases ("Subtitles by the Amara.org community", "Thanks for watching"), and they ended up in the transcript.
- Echo was decided for the whole chunk: with 60% of the words equal to the call sound, the whole chunk was dropped, including the "sure" the person said in the middle.
- The transcription could not be redone later.

## Decision

1. **Adaptive cutting** (`Fatiador`):
   - minimum of 3 s, aiming for 20 s, maximum of 25 s, with 600 ms of sound before speech;
   - below the minimum, only a long pause (1.5 s) closes the chunk;
   - after that, the required pause drops from 1.2 s to 0.3 s as the chunk nears the target, and cuts land on natural pauses.
2. **Context for the speech engine:** the end of what the same side said before (up to 220 characters) goes in the `prompt`, together with the team names. This helps continue the sentence and keep the language.
3. **Cleanup:** a lone ghost phrase (in Portuguese, English and Spanish) is dropped, the same phrase at the end of real speech is dropped, and repetition loops are kept only once.
4. **Word-by-word echo:** the microphone text is aligned with the call sound from the same time (1.5 s of slack), by the longest common sequence. Only sequences of 2 or more consecutive words are removed; a lone common word stays. If almost nothing is left, the chunk was only echo. This holds for both sides: if the call sound arrives later, the microphone chunk is cleaned again.
5. **Redo the transcription** from the meeting menu:
   - uses the stored audio (ADR 0154), each side in order, with context, cleanup and echo;
   - only replaces the old one if the new one does not lose too much (less than half the text and 200 fewer characters is refused);
   - runs in the background, and the result arrives through the `reuniao-transcricao` notice.

## Consequences

- The text of each side arrives in larger blocks and a bit later: a 20 s chunk waits for the pause. Live transcription gets slower and more accurate.
- The language is not forced: an English meeting of a person who uses broto in Portuguese stays correct. The context already pulls the language.
- Real-time transcription over WebSocket (Deepgram, Soniox) is left for later: it changes the whole audio path and requires an account with those services.

## Notes

- Short words the engine invents by itself ("you", "thank you", "obrigado", "tchau") are only dropped when they are the whole chunk: at the end of real speech, they stay. Long ghost phrases are also dropped from the end.
- In the echo step, hyphens and dashes separate words: "quinta-feira" and "quinta feira" match.
- A chunk of 4 or more words in which only one word is left after removing the echo was only echo.
