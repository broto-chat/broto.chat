# 0051. Real time that resumes where it left off (SSE with id)

- Status: proposed
- Date: 2026-12-14
- Task: #694. Server only. The web part (storing the last id and handling "reload") comes in #696.

## Context

If the connection drops or the laptop sleeps, the web app misses the events in between and only rereads the panel. Open
conversation, runs and inbox stay stale until an F5. The browser already knows how to ask for what it missed:
`EventSource` sends the `Last-Event-ID` header with the last `id:` it received.

## Decision

1. **The hub numbers and stores.** Each event of a workspace gets an increasing number and the hub
   keeps the last 500 events or 5 minutes, whichever comes first. In memory only, no new table,
   what SSE already sends today and nothing more.
2. **The id is `epoch.number`.** The epoch is a random 8-hex draw, made per server and per workspace.
   An id from another server (restart) or another workspace never matches the receiver's epoch.
3. **Every event goes out with `id:`.** On reconnect with `Last-Event-ID`, the server resends what was missed,
   in order, through the same visibility filter as the new connection (#257, #593). The resend and the
   listening start at the same instant, so nothing is lost and nothing repeats.
4. **The "reload" contract.** When resuming is not possible, right after `pronto` comes
   `event: recarregue` with `data: {"motivo":"..."}`. Reasons: `fora-da-janela` (the gap is larger than
   what is stored), `desconhecido` (malformed id, from a number that does not exist yet or from a workspace
   with no history) and `outro-servidor` (different epoch: server restarted or another workspace).
   On receiving it, the web app rereads the panel and the open screen, as it does today after a drop.
   Without `Last-Event-ID` (first connection), nothing is resent and no "reload" comes.
5. **Fixed memory limit:** 500 events per workspace, pruned on every new event.

## Consequences

- Someone who misses an event because of a filter gets no `id:` for it; on reconnect, the resend filters
  again and gives the same result.
- Restarting the server always produces a "reload" for whoever was connected.
- Request a security review from @dev6: the resend uses the same visibility function as the connection.
