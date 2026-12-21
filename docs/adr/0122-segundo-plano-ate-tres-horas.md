# 0122. Background work can take up to 3 hours per session

Date: 16/12/2026 · Status: accepted (adjusts ADR 0084)

## Context

Each provider response has a 30-minute limit. In Claude Code, one response is the whole session, because it runs the tools inside. Real background work goes beyond that: setting up the project, changing the code and running tests. On the first real use, two jobs (#597 and #599) were cut at 30 minutes, in the middle, with no report.

## Decision

- In the background, the provider response can take up to 3 hours, or the configured limit, if it is larger.
- In conversation, the limit stays as usual.

## Consequences

- Long work finishes and sends the report, instead of dying silently.
- Stopping stays up to whoever asked: `parar_trabalho` or the Stop button on Home.
