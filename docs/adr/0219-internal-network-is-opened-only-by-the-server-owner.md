# 0219. The internal network is opened only by the server owner

- Status: accepted
- Date: 2026-12-24

## Context

Fetching tools refused private addresses, but the list of allowed sites of an agent also counted as a
list of exceptions: whoever managed an agent could give it the cloud metadata service or a local
service. The browser on the agent's computer checked only the first address it was asked to open.

## Decision

1. The list of allowed sites of an agent only restricts.
2. Exceptions live in the workspace settings (`networkExceptions`, host or host:port). Adding one
   takes `workspace.ajustes` and being the owner of the server, because a workspace can be created by
   someone who does not run the machine. Changes go to the audit log. Agents cannot change the list.
3. Link-local and cloud metadata addresses are never allowed, with or without an exception.
4. One rule (`checkDestination` in `packages/types`) serves the server and the agent's computer.
5. The computer's browser checks every request, redirects included.

## Consequences

- Agents that reached an internal address through their site list need a workspace exception.
- A dev server on the agent's computer, opened in its browser, needs `localhost:port` as an exception.
- Not covered: the terminal of the agent's computer, the browser a person starts from its desktop,
  WebSocket handshakes, and a name that changes address between the check and the browser's own lookup.
