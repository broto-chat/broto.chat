# 0230. The agent browser goes through a local proxy

Date: 2026-12-24. Status: accepted.

## Context

The computer checks every request of the agent browser before letting it continue. The check resolves
the name, and the browser resolves it again when it connects. A name can answer a public address the
first time and an internal one the second.

## Decision

The computer runs one proxy per agent, listening on the loopback interface only. The browser sends all
its traffic through it, loopback included. The proxy resolves the name, applies the destination rule and
connects to the address it has just checked. QUIC and WebRTC outside the proxy are turned off. The
request check stays, so a blocked page is refused before it leaves the browser.
WebSocket goes through the proxy too, so the destination rule now covers it (ADR 0223 left it out).

## Consequences

- No new dependency.
- The browser ignores proxy settings from the system or the environment. A computer that only reaches
  the internet through another proxy cannot browse until the local one learns to chain to it.
- The proxy asks for no credentials. A local process can use it and gets the destination rule of that
  agent. Local processes already reach the network directly.
