# 0149. System sound for meetings through the Mac helper, which rebuilds itself

Date: 17/12/2026 · Status: accepted

## Context

In the Mac app, the sound of the others in the meeting came from Chromium, through `getDisplayMedia` with loopback audio. It already uses a CoreAudio tap, but says nothing about what happens to it. In a real recording, the computer sound stopped at 41 s, and the microphone kept going. Three things break a tap:

- the sound output changes (headphones, AirPods);
- the Bluetooth headset switches profile, and the format changes;
- the Mac audio service restarts.

Chromium does not warn about any of these cases nor redo the capture. To make it worse, without permission the track arrives already ended and with no error.

## Decision

1. **A new Swift helper, `broto-som`**, in the same package as the notch (`apps/desktop/notch`). The app starts it when a meeting begins and stops it when it ends. The two talk through JSON lines over stdin/stdout. The helper opens no network, writes no file and carries its own Info.plist inside the binary, with the permission phrase.
2. **The capture:**
   - a private CoreAudio tap (macOS 14.2 or newer) of the whole Mac except the helper itself, mono, which does not mute the sound for the person;
   - a private aggregate device that contains only the tap, without the output, so changing output never takes a device from under it;
   - the audio comes out at 16 kHz mono, 16-bit PCM, each block with the ms at which it starts.
3. **The capture is redone:**
   - when the default output changes;
   - when the tap format changes;
   - when the audio service restarts;
   - when nothing has arrived for 3 s **and** some app is playing sound. A tap delivers nothing while nothing plays, so real silence does not count as a drop.

   Before reopening, it waits 250 ms to settle. If it does not open, it tries again every 1 s until the meeting ends. The meeting never stops because of this.
4. **The page puts the audio on the meeting's timeline.** A gap becomes silence, up to 10 min at a time, and the transcript times stay right. While the capture is being redone, the pill shows "reconnecting".
5. **The "System audio" permission shows up in This computer**, read from the real Mac:
   - Allow turns the capture on for a moment, which is what makes the Mac ask, and opens the `Privacy_AudioCapture` panel if it stays denied;
   - without permission, the helper keeps trying, and the recording goes back to hearing the others as soon as the Mac allows it.
6. **With headphones, the microphone opens without echo cancellation**, which would only muffle the person's voice.
7. **Outside the Mac, with an old macOS or without the helper, the browser path stays**, with the automatic reconnect.

## Consequences

- The Mac app carries two Swift binaries in `Resources`. The release checks `broto-som`: universal, with the hardened runtime and with the Info.plist inside.
- The system audio permission is requested by the helper, but stays with the app that starts it.
