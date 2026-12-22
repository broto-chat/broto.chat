# 0080. Background processes and watchers

- Status: accepted
- Date: 2026-12-15

## Context

`rodar_comando` waits for the command to finish, with a 10-minute limit. A development server
(`npm run dev`) never finishes, and a long build or test suite holds up the agent's whole run.
With no way to leave something running, the agent cannot bring up the project it just installed,
and has no way to say "tell me when the build ends" without checking in a loop.

## Decision

1. **Three tools in the `comandos` group:**
   - `processo_iniciar` (write, high risk): runs the command in its own process group and returns
     right away with the id. It takes the same vault keys as `rodar_comando`; output read later
     comes out with the values hidden.
   - `processo_ver` (read): without an id, lists the processes; with an id, shows state, code,
     ports announced in the output (`localhost:5173`, `port 3000`) and the last lines.
   - `processo_parar` (write, low risk): TERM to the group, KILL after 5 s.
2. **One manager, in both places** (`@broto/tipos/processos`, `GerenteDeProcessos`): on the agent's
   machine, through the protocol's `processo` order; without a machine, in the agent's folder on
   the server. Output goes to `.broto/processos/<id>.log` (up to 20 MB), state to `estado.json`.
   Up to 6 running processes per agent. A process from before a restart becomes `perdido`.
3. **Watchers** (`vigias` table): a "wake me when..." request, with conversation, thread, person,
   target, next check and deadline. The engine's clock checks the due ones; when the condition
   happens, the engine wakes the agent in the originating conversation only once (`recebe` with the
   key `vigia:<id>`) and the watcher becomes `disparou`. After the deadline, `vencida`, without
   waking anyone.
4. **The first watcher is process end.** `processo_iniciar` creates one by default
   (`avisar_ao_terminar`), checked every 15 s, with a 7-day deadline. The notice carries the exit
   code, the duration and the last 30 lines. Stopping on purpose cancels the watcher. A machine that
   is off postpones the check; a vanished process warns that the machine may have restarted.
5. The server, on exit, terminates the groups it opened.

## Consequences

- The agent brings up a project and keeps chatting; the end of a build becomes a message that
  resumes the work, with no routine or loop.
- The watchers table is the base for the next "come back when" features: webhook link and watched
  page.
- Processes outlive the end of the run, so they occupy the machine until someone stops them; the
  limit of 6 and the `comando.processo` trace make this visible.
- There is no processes screen on the web yet; they show up in the trace and through the tool.

## Addendum (2026-12-15): output with vault keys

A process started with vault keys could print one of them, and the watcher notice would carry the
last part of the output unmasked into the conversation. Now the process stores the names of the keys
it received (and whether it carried the team's GitHub), the watcher does too, and every read of the
output (the notice and `processo_ver`) goes through the mask. After a restart, the values are
fetched again by name; if that fails, the output is withheld and the notice says so, instead of
showing a key.

## Addendum (2026-12-19): manager details

- The output merges stdout and stderr in the same log. Past 20 MB, the log stops growing with a
  warning at the end and the process keeps running: the disk does not fill up with an endless log.
- The own group exists so that stopping takes down the command and everything it opened (npm, node,
  esbuild).
- `estado.json` keeps the 40 newest processes; the logs of the older ones stay in the folder.
- Ports come from the output (`localhost:3000`, `0.0.0.0:8080`, `port 5173`, `porta 4000`), only
  between 80 and 65535, and are written to the state when they change.
