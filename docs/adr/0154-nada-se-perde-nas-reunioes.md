# 0154. Nothing is lost in meetings: audio stored before becoming text, chunks stored on the device and the resumed meeting

Date: 12/17/2026 · Status: accepted

## Context

A meeting chunk existed only in the page memory until the server transcribed it:

- if the speech engine failed 4 times, the chunk was lost;
- if the app crashed, the page reloaded or the network dropped, the in-memory queue went with it;
- a meeting left recording (the app closed midway) could only be finished, never resumed;
- quitting the app or the Mac sleeping in the middle of recording neither warned nor ended anything.

## Decision

1. **The server stores each chunk's audio before transcribing.** The file goes to `DATA_DIR/reunioes/<id>/` and the row to `reuniao_audios`.
   - If the engine fails, the chunk stays **pending** and the server answers 202. A job retries every minute, up to `TENTATIVAS_DO_TRECHO` times.
   - At the end, that meeting's pending chunks get one last chance before the notes.
   - The audio stays `DIAS_DO_AUDIO_DA_REUNIAO` days after the end, so it can be retranscribed, and goes away together with the meeting when it is deleted.
2. **The page stores each cut chunk in IndexedDB** (the WAV, who spoke, when and from which meeting) and only forgets it when the server receives it.
   - With no server right now, the chunk stays stored. The shell sends what is left on open and again every 2 minutes.
   - The server refusing for good (meeting deleted or finished) also makes it forget the chunk.
3. **A meeting left recording can be resumed.** "Keep recording" goes back to recording in the same meeting, with times counting from the real start. "Finish and write the notes" first sends what stayed stored on the device.
4. **In the app:**
   - quitting in the middle of a recording asks first; "Stop and quit" ends the meeting and waits up to 15 s;
   - the Mac going to sleep ends the meeting cleanly, and what did not arrive stays stored on the device.

## Consequences

- The server now stores meeting audio for 30 days. Before, only the text stayed.
- A chunk may reach the text minutes after it was spoken, when the speech engine comes back. Live transcription shows when it arrives.
