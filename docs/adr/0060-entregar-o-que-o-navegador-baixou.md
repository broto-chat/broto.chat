# 0060. The agent delivers in the conversation what the browser downloaded

- Status: accepted
- Date: 2026-12-14
- Related: 0059 (team machine and help on the screen)

## Context

An agent clicked "download XLSX" in a dashboard and said it could not bring the file into the
conversation. The download existed, but it stayed on the machine, in the downloads folder of the agent's Chrome.
`entregar` only sees the agent's folder on the server, and the two folders are not the same when the
machine is another one.

## Decision

1. **Where Chrome downloads.**
   - Before opening the agent's browser, the machine writes into its profile preferences that
     downloads go to `<agent folder>/Downloads`, without asking where to save.
   - The other preferences stay as they are. The "save as" window would force the agent to find
     the button on the screen.
2. **Two new orders for the machine.**
   - `baixados` lists finished files, newest to oldest, at most 50.
   - `baixado` returns a file by exact name, in base64, up to 10 MB. That is what fits whole through the
     machine channel, which accepts up to 16 MB.
   - A name with a path, a hidden file, a half-finished download (`.crdownload`, `.part`) and a folder are
     refused.
   - On the person's computer (desktop app), the browser downloads into their folder: both orders
     refuse, and the agent asks the person for the file.
3. **Two machine tools, in the `computador` group, read level.**
   - `navegador_baixados` lists name, size and how long ago.
   - `entregar_baixado` writes the file to `baixados/` in the agent's folder on the server, with the name
     stripped of slashes and leading dots, and creates the delivery. The card appears in the conversation like the one from
     `entregar`.
   - Whoever has only the computer delivers what was downloaded, without needing file access.
4. The instructions of an agent with a machine mention both tools and ask it to try before saying
   it cannot bring a download.

## Consequences

- A report downloaded in a dashboard reaches the person in the same conversation.
- Files above 10 MB still do not go through. Sending in parts waits until a real case shows up.

## Notes

- The agent's HOME on the machine is its folder. Besides `.crdownload` and `.part`, `.download` and `.tmp`
  also count as a half-finished download.
