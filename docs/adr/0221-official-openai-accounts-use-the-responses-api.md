# 0221. Official OpenAI accounts use the Responses API

Date: 2026-12-24. Status: accepted.

## Context

OpenAI shut down `gpt-5` and `gpt-5-mini` on 2026-12-11. On the replacements, tools together with
reasoning require the Responses API. Ollama and compatible services only offer the Chat Completions
format.

## Decision

The `openai` provider speaks two protocols, chosen by the address. An address under `openai.com` uses
the Responses API. Any other address, and the local runtime, stays on Chat Completions.

On the Responses API:

- `store: false`: OpenAI does not keep the response and the history stays only in broto.
- The output items of a response that calls a tool (with the encrypted reasoning) stay in the history
  of the run and go back in the next request, only to the same model. If the account refuses that
  reasoning (the account changed in the middle of a run), the request goes again with text and calls
  only.
- `strict: false` on tools, because broto schemas have optional fields.
- The effort of the agent is sent as `reasoning.effort`.

A shut down model is not swapped silently: the price and the spending limit use the name saved in the
agent, and the same name may exist on a compatible address. The error says which model to choose.

## Consequences

- An agent saved with `gpt-5` or `gpt-5-mini` on an official account needs its model chosen again.
- The history of a run is larger on official accounts.
- Responses API features (hosted tools, state on their server) are left out.
