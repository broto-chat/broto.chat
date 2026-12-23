# 0145. A team that understands itself: a readable board, status only when it changes, PR rules in CI and a headless browser

Date: 2026-12-17 · Status: accepted

## Context

The same workday as ADR 0136 (2026-12-16, the team that looks after broto.chat itself inside the local broto.chat) left four communication and control problems, besides the load ones:

- The PM had no way to read the Tasks board. The tools could only create tasks and comment. She did the triage without checking, wrote "every issue has an owner" and took it back 4 minutes later. Two agents worked on the same task, and another went through three owners in different messages.
- The follow-ups repeated the same status every 10 or 20 minutes ("still blocked", "still waiting"), each time in other words. One agent sent six of these, another seven. The repetition guard only caught text almost identical to the last message.
- Co-author and format of PRs were checked by hand by two agents, with failures.
- Seiva said the machine "has no screen". "This server" on the Mac has no virtual desktop (Xtigervnc is Linux) and did not find Chrome, which on the Mac sits outside the PATH. The prompt, being macOS, still described "a real computer" with screen, mouse and keyboard.

## Decision

- **Readable board.** `ver_quadro` lists the tasks with number, state, title, owner, priority, deadline and plan, with a filter by state, owner and words. `ler_tarefa` brings a whole task by number: description, who created it, plan, log, proofs and the latest comments. Both are read tools and apply with tasks set to `ler`.
- **Who sees what on the board** is the notes rule: the agent sees the tasks with no owner, its own and those of colleagues with no department or in the same department. The main agent sees the whole board. `comentar_tarefa` follows the same rule. The prompt says to check the board before stating who is handling what.
- **Speak only when it changes.** In a follow-up, or when no person woke the agent, a status with no news (`ehStatusSemNovidade`: "continua", "segue", "ainda" with "parado", "esperando", "fora do ar", or "nada mudou") stays quiet if the agent's last message in the conversation, within the last 3 hours, was already one. Text with a sign that something moved (done, back, opened, PR #N) never counts as a status. Whoever was called by a person always answers. The follow-up scheduled by Broto asks for the silence mark when nothing changed, instead of "say who it depends on, just once".
- **PR rules in CI.** The "PR rules" step (`scripts/regras-do-pr.ts`) breaks the PR when the title or a commit leaves the `tipo(escopo): o que mudou` format, when `Co-Authored-By: Claude` is missing or another co-author shows up, and when the title has an em dash. Merge commits and bots are left out. A PR with no cited issue only gets a warning, because the team does not yet link every change to an issue. The check moved to CI because, in the first real use, two agents checked co-author and format of each PR by hand and let things through. The script reads the PR event from `GITHUB_EVENT_PATH` and only runs in the CI of a `pull_request`.
- **Headless browser.** When the machine has no desktop, the agent's browser runs without a window, with its own profile (`argsSemTela`). The picture is the page's, and the mouse and keyboard become events inside it (`eventosDoMouse`, `eventosDoTeclado`), without touching the screen of whoever is at the computer. Chrome is looked up where each system installs it. The prompt describes this case as it is and says to try `navegador_abrir` before saying there is no screen.

## Consequences

- The PM and the PM agent read the board without asking a person. A department agent does not see the tasks of another department, nor their comments.
- The quiet status does not schedule another follow-up because of the promise ("I will look again in 1 hour"). The agent comes back when someone answers, when it scheduled it itself with `agendar_retorno` or when the machine comes back.
- A repeated status in other words, but without the words in the list, still goes through. The list grows when a new case shows up.
- A PR with a commit outside the format needs to rewrite the branch before merging. The step is not yet required in the `main` protection: it enters it after running green on the first PR.
- In the headless browser, `pedir_ajuda_na_tela` does not apply: there is no screen for the person to take over, and the login only they can do becomes a request in the conversation. A program with a window still does not open on that machine.
