# 0161. Edit a file by slice

Date: 2026-12-17 · Status: accepted (continues ADR 0160)

## Context

To change one line, the agent rewrote the whole file with `escrever_arquivo`: it read everything and sent everything back, and each following step carried both copies in the context. Claude Code with a machine has its own edit tool turned off (ADR 0083), so there was no other way.

## Decision

- **`editar_arquivo`** replaces an exact slice (`trocar`) with another (`por`) and does not touch the rest. The slice must appear only once; with `todas`, it replaces every occurrence.
- **The error teaches the next step**: a missing slice asks to copy it as it is, reading or searching first; a repeated slice says how many times and on which lines, and asks for more lines around it.
- In a file with Windows line endings, a slice written with `\n` also matches.
- It uses the read and write that already exist, so it works on the machine and on the server with no new order in the protocol. On the machine, the file goes back and forth whole over the network (up to 10 MB), but only the slice goes through the model.
- `escrever_arquivo` stays for creating or replacing a whole file.

## Consequences

- A small change costs the model the size of the change, not the size of the file.
- Two consecutive edits of the same file, with the person touching it in between, may fail because the slice changed; the error says to read again.
