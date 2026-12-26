# 0243. A routine that asks for the current picture always posts it

- Status: proposed
- Date: 2026-12-26

## Context

Every routine was told to stay silent when there was nothing new, including one whose request is the current picture ("tell me every day how the backup, the support and the site are"). The repeated status filter of ADR 0145 also reached routines, so a second run within three hours could be dropped.

## Decision

The request text decides, in a pure function (`asksForFullStatus`). It is a status request when it asks how things are, a status, a summary or a report. It is not one when the text has a condition (if, when, unless, only), asks for silence, asks to watch or to be warned, or asks only about what changed. "Even if nothing changed" is not a condition. One-time follow-ups are left out.

The two mistakes do not cost the same: missing a status request keeps the old behavior, while taking a watch for one posts on every run against what the person wrote. In doubt, the answer is no.

For a status routine the prompt asks for the whole picture instead of allowing silence, and neither the silence mark nor the repetition filters drop a reply that has text. Watch routines, follow-ups and conversations between agents keep the rule of ADR 0145.

A stored setting on the routine was the other way. It needs a migration and a control on screen, and would not cover the routines that already exist.

## Consequences

- Existing routines get the behavior without being edited.
- The words are Portuguese and English. A request phrased in another way keeps the old behavior, and the list grows when a case shows up.
