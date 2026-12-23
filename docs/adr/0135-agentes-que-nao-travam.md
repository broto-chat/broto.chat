# 0135. Agents that do not get stuck: terminal by role, a task that waits, time in the right timezone and files that arrive

Date: 2026-12-16 · Status: accepted

## Context

First use by a real development team (MASP, 2026-12-14 to 2026-12-16: a PM, three devs and a QA on Claude Code). Of the tasks, only one dev could go end to end. The rest stopped at points that were not part of the work:

- Seiva created the team without stating the accesses, and the agents were born with commands turned off. Only Rui got the terminal afterwards. Nina asked to "turn rodar_comando back on" six times, and the QA could not open a zip or read the Actions log.
- With no terminal, the agents tried GitHub through the browser and asked someone to log into the account. The connector returned "downloaded the file" without the text, because the content comes in an MCP `resource` part, which broto discarded.
- With no machine of their own, the agent was not told it could install whatever was missing, and asked before installing `gh`. Git without an author name failed on commit.
- Each request for an OK in Claude Code became a message "I need your OK to continue.", without saying what for: seven in a row in one reply.
- The "take over my screen" request expired in 5 minutes, the same deadline as risk approvals, and the QA sat blocked at login four times.
- A task with an open item went back to the agent right away, even when it said it was waiting for a person: eight turns in one minute, eight nearly identical messages, and the task went to "ready for review" with nothing done.
- "I'll be back at 20:02" when it was 17:02: the times returned by the tools came out in UTC, and the agent rescheduled thinking it had made a mistake.
- What an agent delivered in the conversation (zip, video) did not reach the folder of whoever was reading.
- Proof and plan only accepted the task of their own run.
- The AI account limit became a final error, and someone had to send "try again".

## Decision

- **Access by role.** Creating an agent whose role starts with dev, QA, engineer, front-end, back-end, mobile or devops turns on `comandos` and `arquivos` for writing, on top of what was requested. The role is read only up to the first ":" or ",", so "PM: distributes among the devs" stays PM. Changing access returns what ended up in effect, and the right hand checks with `ver_time` before reporting.
- **With no terminal, the agent says why.** The prompt of one that does not run commands states the missing access and who grants it, instead of "the tool disappeared".
- **GitHub through git and gh.** The prompt tells it to read code, PRs, diffs and Actions logs with `git` and `gh` (`gh pr diff`, `gh run view --log-failed`) and never ask for a browser login. An MCP app's result joins the text of the `resource` parts and cites the `resource_link` ones.
- **Install without asking.** With no machine, the prompt says what the server has and that things can be installed in the agent's folder: `npm i -g` lands in `.ferramentas/` (`NPM_CONFIG_PREFIX`), which goes on the PATH, along with `.ferramentas/bin`. A command that does not exist returns how to install it. Git gets a fallback `EMAIL`, without overwriting what the repository already has. The installer and the Docker image ship `gh` and Node.
- **One OK request per message, saying what for.** Requests from the same run go into the previous message as long as nobody has written after it (notice `mensagem-alterada`), and the text states the action.
- **A request to a person does not expire on its own.** Tools that ask for an action from the person (`pedePessoa`, such as screen help) stay out of the approvals' expiration deadline. If the agent tires of waiting, the request stays open, and whoever answers it wakes the agent (`acordaSeJaParou`).
- **A waiting task does not come back on its own.** The task does not reopen right away when the run scheduled its own return (including the return broto schedules through the promise), has an open OK request or is waiting for a colleague. And a turn with no progress (no new item, diary entry or proof) stops the loop: the task stays in "doing" with a comment explaining why, instead of falling into an empty review.
- **Time always in the workspace timezone.** `horaNoFuso`, `dataHoraNoFuso` and `quandoNoFuso` in `@broto/tipos`. The contract rule `hora-no-fuso` blocks `toLocale*String(` in the engine and the server.
- **Deliveries reach whoever reads.** A conversation's deliveries go to each agent's `recebidos/`, like attachments (ADR 0068), up to 100 MB.
- **Plan and proof by number.** `planejar`, `marcar_item`, `anexar_prova` and `registrar_progresso` accept `tarefa` (the number) outside the task's run.
- **Usage limit resumes on its own.** At the account limit, the run goes back to the queue for the time the limit returns (or 30 minutes, with no time), up to three times, and the message states the time in the right timezone. A failure with no reason from the provider is retried once.

## Consequences

- A team created through the conversation comes out already coding. Anyone who wants a dev without a terminal must say `comandos: nenhum`.
- Existing agents do not change: the owner turns access on in the agent's screen.
- The conversation gets shorter: one OK card at a time, with no rounds of repeated status.
- A stuck task shows up as "doing" with the reason in the comment, not as ready for review.
- Copying large deliveries takes up disk in the folder of each agent in the conversation.
