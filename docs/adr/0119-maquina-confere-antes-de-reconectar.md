# 0119. The machine checks the connection before reconnecting

Date: 16/12/2026 · Status: accepted (adjusts the sleep watcher from #538)

## Context

On the first use with 14 agents working on a Mac, the machine "This server" dropped and came back 16 times in a bit more than an hour, every minute or two, for about 15 seconds each time. The commands the agents were running in that interval failed, even an `echo ok`.

The sleep watcher reconnects whenever the process clock jumps by more than 25 seconds. That jump also happens without any sleep: with the system busy, or with the Mac's App Nap holding back the clocks of a background process. In those cases the connection is alive, and dropping it kills the orders that were in the middle of running.

## Decision

- When the clock jumps, the machine sends a `ping` to the server and waits for the `pong` for 5 seconds.
  - If the pong arrives, the connection stays and the log says the clock jumped.
  - If it does not arrive, or if the connection was already closed, it reconnects as before.
- The server answers the `ping` with the same number. An old server does not answer, and the machine reconnects after the 5 seconds.

## Consequences

- Real sleep still reconnects: a dead connection does not answer the ping.
- A clock jump without sleep no longer drops the agents' commands.

## Notes

- The sleep watcher compares the wall clock every 5 s; a jump of more than 20 s beyond the beat
  counts as sleep. The watcher's timer does not keep the process alive.
- In-flight orders are kept per connection. When it drops, its orders are left interrupted (the server
  already failed the request with a reason) and the late reply does not go over the new connection. The key is connection
  plus id, because the server's ids (o1, o2...) restart when it restarts: an old o1 neither
  erases nor swallows the new connection's o1.
