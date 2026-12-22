# 0059. Team machine for every agent, and the agent asks for the person's hand on the screen

- Status: accepted
- Date: 2026-12-14
- Related: 0024 (desktop app), 0058 (new server version)

## Context

broto already had a machine with a screen per agent: one Xtigervnc per agent, browser, screen
and browser tools, watch live, take over and hand back. Three things were missing, and they showed up
together in a real conversation: an agent was asked to open a site that builds its content in the browser.

1. **The agent had no machine.** A machine was chosen agent by agent. Without it, the screen and browser
   tools do not even appear, and the agent read the page from outside, nearly empty.
2. **The agent had no way to ask for help on the screen.** Signing in to an account, a code that arrives on the person's
   phone and a robot check can only be solved by the person. It depended on someone taking over
   on their own, and nobody knew they were needed.
3. **Any team member could take over any agent's screen.** On the screen you can do everything
   the agent does, including with its logins.

## Decision

1. **Team machine.**
   - `ajustes.maquinaPadraoId` is the machine for whoever did not choose one. Each agent still keeps its
     own screen, browser and folder on it.
   - With no value, on a VPS (`BROTO_INSTALACAO=vps`, with the machine program), the server turns on
     "This server" the first time an agent works and marks it as the team's. The installer already
     puts the screen and browser on it.
   - `null` leaves agents with no machine of their own, only the folder.
   - Deleting the team machine sets `null`.
   - The engine only accepts a machine from the same workspace.
   - The choice lives in Settings › Machines. In the profile, the empty option becomes "The team's".
2. **`pedir_ajuda_na_tela`.**
   - A machine tool that always asks the person (`pedePessoa`), with what to do and a detail.
   - The conversation card has three buttons:
     - **Open X's screen:** the live screen, already in control, with a note field and "Done,
       hand back";
     - **Already did it;**
     - **Can't right now.**
   - On answering, the agent receives who did it and the note. It waits for the screen to be free and looks again
     before carrying on.
   - Handing the screen back through the agent's panel, with the request open, also answers it ("done"), if whoever
     handed it back decides its requests.
   - The agent's instructions say to leave the right page open before asking. They also say to
     never try to solve a robot check on its own.
3. **Who takes over.**
   - Taking over the screen requires deciding the agent's requests (owner, lead or sector deputy,
     "approve actions of any agent") or managing machines.
   - Watching stays open to whoever sees the agent.
   - The server refuses the connection; the screen disables the button and says why.
4. **A page that arrives empty.** `abrir_pagina` warns when the HTML has almost no text: with a machine,
   it says to open it in the browser; without a machine, it says a computer with a browser is missing.

## Consequences

- On a VPS, every agent has a computer with a browser without anyone configuring anything.
- The help request is a request like the others: it appears in the Inbox, in the phone notice and in the notch.
- Left for later:
  - the note when handing back through the agent's panel;
  - the "I'll do it in 2 minutes" before handing back.
