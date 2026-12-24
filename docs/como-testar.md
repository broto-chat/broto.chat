# How to test broto.chat

Before calling a job done: `bun test`, `bun run typecheck` and `bun run lint` passing, and
the flow seen working. Pick the cheapest path that proves the change.

| Path | When to use | Cost |
|---|---|---|
| 1. Automatic tests | always | low |
| 2. Browser demo | screen-only change | low |
| 3. Dev server + browser | flow with server, agents, approvals | medium |
| 4. MCP connector | test agents and management through chat, no screen | low |
| 5. The person's Chrome | check in a teammate's real app | medium, needs the person |
| 6. Computer control | desktop app, Mac permissions, tray | high, needs the person |
| 7. Headless Electron (Linux) | desktop app with nobody there | medium |

## 1. Automatic tests

```bash
bun install
bun test            # no network and no external database; the demo provider plays the model
bun run typecheck
bun run lint
bun run ci:local    # the same checks as CI; --rapido skips the audit, which uses the network
```

A new rule, a new test in the same folder (`*.test.ts`). Pure rules live in `packages/types` and
are tested without a server.

## 2. Demo (no server)

`cd apps/web && bun run demo` generates the front end with a fake server inside the browser
(`apps/web/src/demo/`), with a ready-made team, conversations and approvals. Serve the generated folder with a static
server. With `?app=1` in the address the demo fakes the desktop app bridge and shows
Settings › This computer; with `?saiu`, it opens already signed out, on the sign-in screen. The demo
badge sits at the top and has an x, so it never covers a button. To check screens by
automation, `window.__vai('/w/broto/agentes')` navigates without clicking.

On top of the same demo, in a headless Chrome:

- `bun run prova --funcao canal --pilotar` follows the function's steps in the map (how to get there, click,
  type, check the effect) and records screenshots and the result in `prova/pilotagem/`.
- `bun run prova --desempenho` measures opening, typing in #geral, memory and bundle, compares with
  `broto.desempenho.json` and fails if it got worse beyond the margin; `--descer` records what improved.

## 3. Dev server

`bun run dev` brings up the server on `:3000` and the front end on `:5173`. Create the account on the first screen: it comes with
`#geral` and Lia, in demo mode (no key) or with a real model (`ANTHROPIC_API_KEY`
or Ollama). Data lives in `.broto/`; delete the folder to start from scratch. Playwright scripts
are good for clicking through the flow and taking screenshots; keep them outside the repository.

## 4. MCP connector

In Settings › AI › Connect to Claude, generate the token and run the command shown
(`claude mcp add --transport http broto <url>`). From there a Claude talks to the agents
(`conversar`), reads conversations, decides approvals and proposals and sees the change history. See
[ADR 0025](adr/0025-conector-mcp-da-pessoa-e-ponte-do-claude-code.md).

Example script: "ask Lia for two backend devs" and check the person's name, the text without an
em dash, the proposal or creation and the history with undo.

Claude in the cloud cannot reach `localhost`: the address must be public and with HTTPS (Tailscale
funnel or a domain).

## 5. The person's Chrome (Claude in Chrome)

1. Load the Chrome skill and the tools in a single call; start by listing the tabs.
2. Open a new tab in the app (the local app prefers `http://localhost:47821`). The session is the person's:
   **never type a password**; if it asks for login, ask them to sign in.
3. Check `/api/health` first: it must bring `app: "broto.chat"` and the `publico` field. Without
   `publico`, the installed app is old.
4. Read the page by its text, click by what is written and filter the console by what matters.
   Do not click anything that opens a browser confirmation without warning.
5. Close the tabs you opened and report what you saw, with a screenshot.

## 6. Computer control

For what exists outside the browser: the app's welcome, macOS permission requests (Screen
Recording, Accessibility), menu bar and "Stop the agents on this computer", update.
Load the computer-control skill before the first step. System permissions: look and
ask the person to click; an agent never approves a permission for them.

## 7. Headless Electron (Linux)

```bash
bun run app:linux                                   # builds the app zip
xvfb-run -a ./broto.chat --remote-debugging-port=9222
```

With Playwright on `connectOverCDP('http://127.0.0.1:9222')` you can click through the welcome,
start the local server, call `window.brotoApp.computador` and check the database backup.

## 8. Update on a VPS

On a test VPS (never the team's), install an old version and watch the new one come in through the screen:

```bash
curl -fsSL https://raw.githubusercontent.com/broto-chat/broto.chat/main/instalar.sh | sh -s -- --versao 0.2.0
```

1. Sign in as owner. Within 6 hours the banner appears; to avoid waiting, use **Check now** in
   Settings › Server.
2. **Update now**: the page shows "Updating…" and reloads on the new version.
3. Check `sudo cat /var/lib/broto-chat/atualizar.log` and `journalctl -u broto-chat-atualiza -n 30`.
4. To test the rollback: stop the service midway (`sudo systemctl stop broto-chat` right after the
   click). The previous one must come back and the screen must say it did not work.

Guide for whoever installs: [vps.md](vps.md).

## Minimal regression script

- [ ] Create an account, chat with Lia, get a reply.
- [ ] A risky action stops and asks for ok; approving resumes from where it left off.
- [ ] Ask Lia for an agent: a person's name, proposal or creation, history with undo.
- [ ] A routine with a schedule fires; a routine with nothing new posts nothing.
- [ ] Vault: ask for a secret in the conversation; the value does not appear anywhere.
- [ ] A person with the "only their agents" scope does not see another's agent.
- [ ] App: welcome, this computer, release the computer, the agent takes a screenshot.
- [ ] Light and dark theme, and phone (below 64rem).
- [ ] Server with a new version: banner for the owner, Update now, the page comes back on the new version.
