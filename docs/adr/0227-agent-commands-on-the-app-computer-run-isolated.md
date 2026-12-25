# 0227. Agent commands on the app's computer run isolated

Date: 2026-12-24
Status: accepted

## Context

A computer started by the desktop app, or by its server, runs on the person's machine. An agent needs to work there with real tools, inside a space of its own.

## Decision

On macOS every agent command (terminal and background) is born inside `sandbox-exec`, and its children inherit it. A command can:

- write only in the agents' folders, the shared folder, `/dev` and the temporary files that `mktemp` creates with its default name;
- read the system and the programs installed on it, but not the app data folder, apart from the folders above and the downloads;
- use the network, and local sockets only inside the folders above, plus the one name resolution needs;
- signal only processes of its own sandbox, without opening apps, sending Apple events or changing the Mac's preferences.

`HOME` is the agent's folder, and `TMPDIR` is inside it. The system `mktemp` ignores `TMPDIR`, which is why its default names are allowed in the user's temporary folder.

Nothing an agent writes is read, written or run outside the sandbox by the connector, with the exception of the temporary files described under Limits. File tools, snapshots and the program check run the connector itself inside it, through one function. The connector's own state (process records, browser profiles, downloads) lives in a folder the agent cannot write. What the connector runs outside is called by a fixed path. The computer's browser only opens web addresses, and the virtual screen is not started on an isolated computer. The profile also denies control of input devices; that rule has not been proven on a machine with the Accessibility permission.

Keys go to child processes through standard input. On a server or in Docker the environment keeps working.

If the sandbox cannot be applied, the command does not run.

## Limits

- The allowance for the default `mktemp` names covers the whole user temporary folder, so a command can rewrite a temporary script created by a process outside the sandbox.
- The environment of the person's other processes can be read, including keys that are not among the ones passed through standard input.
- The clipboard is reachable.
- SSH keys and saved sign-ins can be read by their full path.

## Consequences

Programs and projects outside the agent folders cannot be changed, and the person's own sign-ins kept in their home folder (git and the like) no longer apply to the agent. An agent's browser starts with a new profile, so sites it was signed in to ask for the sign-in again.

The strong boundary is still a computer in Docker or another operating system user. `sandbox-exec` is deprecated by Apple, a command that creates its own sandbox fails inside, and setuid tools such as `ps` do not run.

Discarded: another operating system user (needs an administrator) and a block in the server (it does not see what a command does).
