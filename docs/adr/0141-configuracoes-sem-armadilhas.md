# 0141. Settings without traps: safe access by default, the read rule on screen, and the server backup from the UI

Date: 2026-12-17 · Status: accepted

## Context

A review of the settings found places where the screen said one thing and the server did another: "Read" access on a custom MCP server gave no tools at all (only what someone marked counts as read, and the screen had nowhere to mark it); unchecking the last agent on a vault key released the key to everyone; every new connection gave write access to all agents; the VPS health reported "no backup" even with the nightly backup running, and its actions did nothing; controls looked like they changed for people who could not change them.

## Decision

1. **There is a single read rule for apps**, in `@broto/tipos` (`appOficial`, `valeLeitura`): the engine decides with it and the screen shows with it. Each tool has a "counts as read" switch for whoever looks after the apps; a tool that changed stays flagged until someone reviews it.
2. **A new connection starts safe:** the main agent reads and writes (writing asks for an ok); the other chosen agents only read.
3. **In the vault, an empty list means nobody.** "Everyone" is a separate button.
4. **The server backup and disk are managed from the UI**, for the server owner: back up now (in the same folder and with the same name as the nightly backup), see what the data folder takes up, and delete old backups, keeping the two newest. The nightly backup records the last backup directly in the database file, without a migration. The size count does not follow shortcuts (a link outside the folder does not count) and stops after 200 thousand entries, so it does not freeze the server on a huge folder: in that case the screen shows the number as "at least". Only a file with the nightly backup name counts as a backup (`broto-AAAA-MM-DD_HH-MM-SS.db`, UTC time), and deleting the old ones never deletes the latest.
5. **Permission is the server's:** each screen decides by `permissoes` (not by role name), disables the control for whoever cannot use it and says why. The sections with permissions come from a single map, read by the menu, the address and the search; whoever arrives without access sees "No access to this section".

## Consequences

- Agents that relied on the default write access on a new app now need someone to open access in "Who uses it".
- The phone QR does not appear when the server address is `localhost`: the screen explains and points to reachability.
