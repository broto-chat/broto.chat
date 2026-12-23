# 0111. Project loop in plain sight

Date: 2026-12-16 · Status: accepted

## Context

Broto already decides whether an agent can merge its own PR by looking at the main branch contract, the deliveries and reverts of the last 30 days and the contract checks (ADR 0092). Those numbers stayed hidden inside the decision: the person saw "the PR was not merged" and the reason, but could not follow whether quality holds up the volume as the agents deliver more. Whoever works with many agents follows the same numbers from the outside: deliveries per week, how much gets reverted and what is missing to trust more.

## Decision

- In the operations panel, each project in the contract list opens its loop: deliveries on the main branch per week (8 weeks), reverts in red inside the bar, deliveries and reverts in 30 days, the rate of the latest checks, the number of rules and gates in the contract, the trust level and whether the agents already merge on their own.
- The list of what is missing is the same function as the merge decision (`prontidao`), computed as if the level allowed it: the level itself remains a person's decision, in the main branch's broto.json.
- A single next step, in the safe order of automating: contract, gates, the first rule (via "Make it a project rule"), checks, volume, and only then raising the level.
- The server reads GitHub with the team's token (`lerLaco`: main branch, broto.json and up to 500 non-merge commits from the last 8 weeks), only for repositories the team itself has already verified in the last 30 days, and caches the response for 5 minutes.
- Without GitHub connected, the panel says what to do instead of showing zeros.

## Consequences

- The person sees the same yardstick Broto uses and understands why a PR came back to them.
- A revert is still counted by the commit title ("Revert", "reverte"); a bug fixed in a following PR does not show up as a revert.
- More than 500 commits in 8 weeks are left out of the count for the older weeks.
