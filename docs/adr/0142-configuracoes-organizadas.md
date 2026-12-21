# 0142. Settings organized by owner: you, the workspace and the agents, with overview, search and undo

Date: 17/12/2026 · Status: accepted

## Context

Settings mixed owners: the workspace name, logo and color lived in "General", inside the Agents group, next to the theme (which belongs to each person) and the agent defaults; "Workspace" sat in the Team group and only had the list, the backup and the danger zone, and the workspace-switch shortcuts led there. The main agent existed on the server, but no screen changed it. There was no search, nor an entry saying what is missing, and changes saved without saying anything.

## Decision

1. **Three groups, by who owns the setting:**
   - **You:** Your account (with Appearance, where the theme lives), Notifications, Connect to Claude.
   - **Workspace:** Overview, Identity (name, logo, symbol, color and time zone), People, Roles, Login and SSO, History, Audit, Data and deletion.
   - **Agents:** Agent defaults (the right hand, how they speak, the "How I did it", the autonomy shortcut), Autonomy, AI and usage, Apps, Machines, Vault, Import and export.
   Server and This computer stay apart. The old addresses still work.
2. **The entry point is the Overview:** the steps to get the workspace ready (AI account, invite the team, an app, a computer for the agents, the brand), which disappear when all are done, and what needs attention now (your usage this month, AI accounts with problems, server health), each one leading to where it is resolved.
3. **Search at the top of the navigation:** finds sections and settings inside them by name and by related words ("2FA", "budget"), only for what the person can open; Enter opens the first.
4. **Every workspace change says what changed, with Undo** (goes back to the previous value, which also stays in the History).
5. **Irreversible actions ask for a confirmation that says what is lost:** removing someone from the team or leaving it; deleting the workspace offers to download the backup first.
6. **Bulk invites:** several emails at once, with how many went through and which failed.

## Consequences

- Whoever looked for "General" finds "Identity" in the Workspace group; the search leads there by "name", "logo" or "color".
- The right hand can now be changed from the UI: Home, the notch and the meeting notes start using the new one.
