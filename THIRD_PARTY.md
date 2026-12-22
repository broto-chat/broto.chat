# Third parties

## Coucou (Louis-CFM/coucou), MIT

Copyright (c) 2026 Louis Raillé

The broto.chat notch follows Coucou's measurements and screen layout (open width of 640 pt,
34 pt header, radius 20 cards, two columns of 322 + 288, spring 0.5 / 0.72, closing after
15 s and 0.6 s after the mouse leaves). It was written from scratch, in our own HTML and Swift: no
Coucou code file was copied. The color values are in `packages/tokens` (group `notch`).

The living Broto in the notch (#788) uses timings and rules from Coucou's `BotEngine`, rewritten by us in
`apps/desktop/notch/web/vivo.js`, each as a named constant: blink every 1.5 s plus 0 to 2 s
(200 ms), breathe 1 to 1.02 over 4 s, look with yaw 0.62 and pitch 0.5 at 30 frames per second, poke
(squash 0.78 by 1.16 in 370 ms), dizzy after 3 pokes in 1.7 s for 3.3 s and the greeting
sequence. The drawing, the expressions and the animations of the Broto are ours.

We do not use the Coucou name, Mochi, its icons or its sounds (see the original project's
`LICENSE-ASSETS.md`): the mascot is the Broto and the texts are ours.

Coucou's MIT license: https://github.com/Louis-CFM/coucou/blob/main/LICENSE

## Local voice engine: sherpa-onnx (Apache-2.0) and open models

The "on this server" voice mode uses sherpa-onnx (k2-fsa/sherpa-onnx, Apache-2.0), with the ONNX Runtime
that ships in the native package (MIT). The models are NVIDIA's Parakeet TDT v3 (CC-BY-4.0, converted by the
sherpa-onnx project) and OpenAI's Whisper Small (MIT). Neither ships in the repository or in the image: the
server downloads them the first time, with a pinned version and hash.

Spoken voice uses Supertone's Supertonic 3 (model under the OpenRAIL-M license, example code under MIT,
converted by the sherpa-onnx project). It does not ship in the repository either: the server downloads it when someone
turns on spoken voice, with a pinned revision and hash. OpenRAIL-M forbids certain uses of the model (for example,
deceiving someone by impersonating another person); whoever downloads it accepts those terms.
