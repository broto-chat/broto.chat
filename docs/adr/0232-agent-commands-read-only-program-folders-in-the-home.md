# 0232. Agent commands read only program folders in the person's home

Date: 2026-12-25
Status: accepted

## Context

On the computer the desktop app runs, agent commands are born inside a macOS sandbox (0227). The person's home is theirs. The agent has its own folder and needs the programs installed on the machine, some of which live in the home.

## Decision

Inside the sandbox the home folder can be listed by metadata only. Reading content is allowed in the agents' folders, the shared folder, the downloads, the connector's own program and the program folders: what the person's terminal `PATH` points to (plus the tool's runtime parts, such as `lib` and `versions`, when the entry is a `bin` inside a dot folder, never the whole tool folder) and a short fixed list of runtime folders. Package registry sign-ins kept inside those folders stay closed. Neither the system keychain service nor the preferences service is reachable.

## Limits

- A tool installed in the home and outside `PATH` and the fixed list does not run.
- A tool in a dot folder that needs another part of its own folder does not run.
- A `PATH` entry that is a folder of documents becomes readable.
- The keychain rule has no automated test.

## Consequences

Agents no longer read the person's documents and settings. A file the agent needs has to be put in its folder or in the shared folder.

Discarded: a list of closed places (it is always incomplete).
