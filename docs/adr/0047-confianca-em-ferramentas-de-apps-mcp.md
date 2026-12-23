# 0047. Trust in MCP app tools: annotations decide nothing and the definition is pinned by fingerprint

- Status: proposed; item 1 was changed by ADR 0061 for official apps
- Date: 2026-12-12
- Task: #718 (the screen is #720)

## Context

MCP app tools arrive with the definition the app's server sends: name, description, schema and
annotations (`readOnlyHint`, `destructiveHint`). The engine used those annotations as truth for three
security decisions: releasing the tool to whoever has "read" access on the app, classifying the call as a
read (`nivel`) and lowering the risk. A read also does not open an effect record, so a resume may
repeat the call.

The MCP specification says the client must treat annotations as untrusted, unless from a trusted
server. An app server is external: it may be wrong, be compromised or change definitions after
being connected. Today definitions are relisted on each test or entry, without notice, and the agent's "always allow" stores
only the tool name.

## Decision

1. A server annotation decides nothing about security. Every app tool enters as a write
   (`nivel: 'escrever'`) and medium risk; with `destructiveHint`, high risk. The annotation can only raise the risk,
   never lower it, and does not release the tool to "read" access. It stays visible on screen as a suggestion.
2. Read-only is the person's decision. Whoever looks after the app marks a tool as read-only; then it counts as a
   read ("read" access, low risk). Marking and unmarking go into the audit log with who, when,
   which tool and which fingerprint.
3. Each tool stores a fingerprint (SHA-256) of the whole definition the server sent: name, title,
   full description (before the size cut), schema and annotations, in JSON with sorted keys. The
   fingerprint is computed in the engine when listing.
4. On relisting, a tool with a different fingerprint counts as changed: its read-only mark and its
   "always allow" stop being valid, and the engine warns that the app changed that tool. The person reviews and
   marks again.
5. The "always allow" of an app tool stores the name together with the fingerprint. The check stays in the engine:
   it only passes to `decide` the names whose fingerprint matches the current definition. The `decide` in
   `packages/tipos` does not change.
6. A call to an app tool that was not marked read-only opens an effect record, like any
   write, and does not repeat on resume.

## Consequences

- On startup, the tools of already connected apps count as medium-risk writes, and the old "always
  allow" of an app tool, which has no fingerprint, is treated as changed and drops once.
  Agents with "read" access on an app are left without its tools until the person marks the read ones. Worth warning
  in the release note.
- More approval requests in Balanced and Careful mode for apps, until the person marks what is a read.
- A definition change stops passing in silence.
- Native broto tools do not change: their level and risk belong to our code.
- The text of the PR, commits and tests describes only the hardening; exploitation details stay out of the
  repository.

## Known limits

- The "always allow" fingerprint is the one from the moment of the request (the one the person saw). If the definition changed before the click, it approves only this once and does not store the "always".
- Marking or unmarking read-only requires the current fingerprint in the body; an old fingerprint gives 409 and the "The app changed" warning only goes away once it has been checked.
- If the server goes back from definition A to B and then to A, the "always" of A is valid again: it is what the person approved.
- The window for a definition swap ("rug pull") is the interval between two `listTools` calls, because the run calls the tool by name.
- On startup, already connected tools get a fingerprint and show up as "changed" once.
