# 0235. An action verifier that does not answer asks the person

Date: 2026-12-25 · Status: accepted

## Context

With the model verifier on, an action the rules allow gets a second check. When that model call failed, the rules' result stood and the action ran.

## Decision

- Without an answer from the model the action does not run on its own. It becomes an ok request that says why, also for tools called through the bridge.
- That request cannot be set to always allow, is recorded in the audit and does not count toward the verifier's block limit.
- Asking is preferred to blocking: a provider outage or an account limit does not stall the work, and a person decides.

## Consequences

Unattended work (routines, background) waits for an ok while the verifier does not answer.
