# 0083. Files on the agent's machine and shared folder

- Status: accepted
- Date: 2026-12-15

## Context

With a machine, the agent's commands ran on it, but `listar_arquivos`, `ler_arquivo`, `ver_imagem`,
`escrever_arquivo` and `entregar` used its folder on the server. The agent wrote a file and the
next `npm test` did not see it; it cloned a project and could not read the README through the tool.
Conversation attachments also stayed only on the server.

Besides, each agent cloned the same repositories and downloaded the same data into its own folder.

## Decision

1. **File tools work where the agent works.** With a machine, they go through a new protocol order,
   `arquivo` (`listar`, `ler`, `escrever`, `existe`), with content in base64 up to 10 MB and the
   same path limit on both sides (never outside the agent's folder). Without a machine, nothing
   changes.
2. **Reading falls back to the server** when the file is not on the machine: an attachment that did
   not arrive, a file from before the machine.
3. **Attachments also go to the machine** before the turn, into `recebidos/`, when it is on and the
   file is up to 10 MB. If already there, they are not sent again.
4. **`entregar` brings the file from the machine** to the agent's folder on the server, from where
   the delivery is downloaded.
5. **Shared folder**: `compartilhada/` in each agent's folder points to a common folder, one per
   computer (`<raiz>/compartilhada` on the machine) or, without a machine, one per team on the
   server (`<dados>/compartilhadas/<time>`). A `compartilhada` name that already exists in the
   agent's folder stays as is. The prompt says to look there before cloning or downloading anything
   large, to put there what others will use, and never to put passwords, keys, `.env` or logins.

## Consequences

- Writing, running and reading happen in the same place; what the agent does through the terminal
  shows up in the file tools and vice versa.
- Files above 10 MB do not go through the tools (the terminal still reads them).
- In the shared folder, an agent reads and changes the others' work, by choice: that is what it
  exists for. The own folders remain separate for the tools; through the terminal, on the same
  machine, they already were not.
- On a system without symbolic links (or without permission to create one), the agent goes on
  without the shared folder.
