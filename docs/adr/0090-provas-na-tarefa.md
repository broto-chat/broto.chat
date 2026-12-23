# 0090. Proofs on the task: the review looks at the work running before the code

- Status: accepted
- Date: 2026-12-15
- Related: 0087 (contract), 0088 (map and proofs of broto.chat), 0089 (high-confidence loop)

## Context

With many agents, reviewing a diff line by line does not scale. Whoever reviews needs to see the work
running: a screenshot, a video, the state diagram from the user's point of view, the test output.
Before, a task in review only said "ready for your review", and the person had to open the code to
know whether it worked.

## Decision

1. **The task keeps proofs** (`provas`, a JSON column, up to 40): image and video become deliverables
   (the file stays in the library), states and output keep the text. Each proof says what it shows
   and, if the project has a map, the map function.
2. **Tool `anexar_prova`**: the agent sends a screenshot or video from the folder (png, jpg, webp,
   gif, webm, mp4, mov), a state diagram (one transition per line, "origin -> destination: action")
   or a test output. The description asks for at least one proof before putting the task in review.
3. **A contract that passed becomes a proof by itself**: `verificar_projeto` with the gates, inside a
   task, attaches "O contrato do projeto passou" with the branch, the commit and the gates.
4. **On screen**, the task detail shows the proofs before the plan, and the review in the inbox says
   how many proofs there are, or "no proofs".

## Consequences

- A review without proof is visible in the inbox: it is the signal to ask the agent for one.
- The state diagram is plain text, so the agent can write it and the person can read it without a new
  library.
