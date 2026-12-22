# 0107. Routine by GitHub event

- Status: accepted
- Date: 2026-12-15
- Related: 0037 (server GitHub app), 0054 (GitHub tools), 0062 (git credential)

## Context

A team of agents working in a repository wants to react to what happens in it: review the PR that
was opened, triage the new issue, answer the comment, check the main branch after the push. Until
now this was only possible with a scheduled routine, which wakes the agent to look and almost always
finds nothing, spending the account limit for nothing. The server's GitHub app already received
signed deliveries, but discarded everything that was not an installation, and the manifest asked for
no events. And the local Broto, on the person's computer, does not receive webhooks: GitHub cannot
reach it.

## Decision

1. **New `github` trigger.** The routine listens for an event (PR opened, ready for review, merged,
   review submitted, issue opened, label added, comment, push to the main branch) and, optionally, a
   `dono/repo` repository. The filter lives in the `quando` field
   (`github:pr.aberto@dono/repo`), with no new column.
2. **Two paths, one key.** On the public server with the GitHub app, the signed delivery triggers
   right away (the manifest now asks for `issues`, `issue_comment`, `pull_request`,
   `pull_request_review` and `push`, all covered by the permissions the app already had). On any
   server, with GitHub connected, Broto reads `GET /repos/{repo}/events` every minute, with ETag (a
   304 does not spend quota) and respecting the interval GitHub asks for. Both paths become the same
   fact with the same key (`pr.aberto:dono/repo:7`), and the agent's inbox does not accept the same
   key twice.
3. **The first read only marks the starting point**: nothing from the past triggers when the routine
   is created.
4. **The event is data, never instruction.** The agent receives a short summary (title, address,
   author, labels and the truncated text) inside the outside-data envelope, as with the ordinary
   webhook. Each fact has its own title in the repeated-alert brake: five opened PRs are five facts,
   not one repeated alert.
5. **The server only talks to api.github.com**, with the team's GitHub token (official connection or
   Broto app), and the repository passes through a narrow rule. When the read fails (private
   repository without GitHub connected, GitHub rate limit), the routine shows the reason in the list.
6. **The routine's agent needs at least read access on an official GitHub connection.** The token
   belongs to the team, but the content goes to the agent; without that access, the reader does not
   read the routine's repository and the webhook does not trigger it. With two GitHub connections,
   the reader uses the token of the first one connected, and what counts is the agent's access to
   either of them.
7. **Cap of 20 triggers per hour per routine**, in the server's memory (resets on restart). What
   goes over the cap is discarded and the routine list says which facts were left out.
8. **A public repository carries a warning** in the list: anyone can write a title and comment that
   the agent will read. It is still outside data, never an order.

## Consequences

- GitHub apps created before this version do not subscribe to events: the owner ticks the events in
  the app settings on GitHub, or waits for the per-minute read, which already works.
- The GitHub events list lags from seconds to a few minutes and carries fewer fields on some events;
  the webhook, when it exists, is the fast path.
