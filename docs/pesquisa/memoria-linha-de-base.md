# Memory: evaluation baseline (2026-12-12, #676)

Fixed set in `packages/engine/src/evaluation/memory` (33 memories, 36 questions: 28 with an answer, 5 with a replaced fact, 8 with no answer). It runs in `bun test`, with no network. Hybrid search uses fake vectors (bag of words). Memories are in write order, the newest last; for a replaced fact, the new version comes after the old one. A question with no answer expects no id: nothing should pass the cutoff.

| search | hit at the top | within the first 5 | new above old (replaced fact) |
| --- | --- | --- | --- |
| text (FTS5) | 22/28 | 26/28 | 1/5 |
| hybrid | 20/28 | 26/28 | 2/5 |

Findings that #540 and #298 should improve:

- Replaced fact: the new memory shows up, but almost never above the old one. Search does not know age.
- No answer: text search always returns something (connecting words match). Top scores: 6.77 with an answer against 2.11 without. A cutoff is missing.
- Curation only protects what it merged itself. Protecting what the person wrote depends on the origin of the message (#530 and #531).

Still missing: the script with a model (remember, say "I don't know", do not invent), outside CI.
