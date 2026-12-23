# 0010. Agent machines, vault and where broto.chat runs

- Status: accepted
- Date: 2026-12-10

## Context

Until now an agent's "computer" was a folder on the server: reading and writing files and running
commands. The reference agent managers go further: each agent has a machine with a
screen, mouse, keyboard and browser, the person watches live and can take control, and
passwords are kept in a vault that the model never reads. broto.chat also needs to run in
different places: on the person's computer, on a VPS, on a company server and, later, in
our cloud.

## Decision

**The machine is a separate program that calls the server.** `apps/maquina` (`@broto/maquina`)
opens an outbound WebSocket to `/api/maquina/canal` with a token. Being outbound, it works
behind NAT and firewalls, with no port opened on the machine. The server sends orders (`exec`, `tela`,
`mouse`, `teclado`, `navegador`, `desliga-tela`) and receives replies; the protocol is in
`packages/tipos/src/maquina.ts`, versioned.

**Four machine types, one protocol:**

| Type | How it connects | For whom |
|---|---|---|
| `servidor` | the broto.chat server itself starts the program as a child process and reconnects it on startup | those who run everything on one computer or a VPS |
| `docker` | `docker run` of the `broto-maquina` image (Dockerfile in `apps/maquina`) | isolating agents from the server |
| `conectada` | the person runs the installer (`curl …/api/maquina/instalar.sh \| sh -s -- --token T`) on another machine | laptop, company server, another VPS |
| `nuvem` | broto.chat creates a VPS in the person's account (ADR 0011) | those who do not want to configure anything |

The token is stored only as a hash; the one for type `servidor` is also kept encrypted in the database so
the server can reconnect.

**Each agent's screen is a virtual desktop.** On the machine, each agent with a screen gets its
own Xtigervnc (on a Unix socket, no TCP port), openbox and a Chrome with its own profile.
The tools `tela_ver`, `tela_clicar`, `tela_digitar`, `tela_tecla`, `tela_rolar` and
`navegador_abrir` (access group `computador`) use xdotool and return a fresh screenshot,
which goes to the model as an image; only the last screenshot stays in the history.

**Watching and taking over go through the server.** The person's browser opens a WebSocket to the server
(authenticated by the session cookie), the server asks the machine for a screen session and the machine
opens a second WebSocket carrying only the VNC bytes; the server joins the two. In watch mode, the
machine itself filters the RFB messages and lets only the read ones through, so mouse and keyboard
do not get through even if someone tampers with the front end. When someone takes over, the agent's screen tools
stop with a notice until the person hands control back. The viewer on the front end is noVNC (MPL-2.0),
loaded on demand.

**Vault.** Logins and keys are stored encrypted (AES-GCM, like provider keys) in the table
`cofre`, each item with the agents that may use it. The value never comes back through the API or reaches the
model: `cofre_digitar` types a login on the agent's screen (asks for approval) and `rodar_comando`
receives keys as environment variables, with the output masked. Each use is recorded.

**Connectors** remain the MCP apps (ADR 0007).

## Consequences

- One installation can have agents on several machines at the same time, and changing an
  agent's machine is changing one field.
- The machine needs Linux with Xtigervnc, openbox, xdotool, ImageMagick and Chrome or Chromium
  to have a screen; without them, only terminal and files. The Docker image brings everything.
- The Docker image was not tested here (the development environment cannot reach Docker Hub).
- Next steps: the cloud adapter; an open desktop app that installs and connects the local
  machine and connects to the cloud; asking the person for a secret in the middle of the conversation; and the browser
  over CDP, so the agent can read the page besides seeing it.

## Notes

- The machine token starts with `bm_`: it never starts with a hyphen, which the command line would read as
  an option, and it is easy to recognize. A token refused on the channel is accepted and closed with code 4001,
  so the machine knows there is no point insisting.
- On `servidor` and `docker` machines the token goes through the environment (`BROTO_TOKEN`), never in the
  arguments, which any user on the server sees in `ps`. On Docker, `-e BROTO_TOKEN` goes without a
  value: `docker` copies it from its own environment. That environment is only the server's safe one (PATH,
  HOME, locale), plus the `DOCKER_*` variables in the Docker case: `BROTO_SECRET`, AI keys,
  SMTP and server tokens never reach the machine, which runs agent commands.
- The machine log keeps the last 200 orders in memory, with a summary that does not carry
  what was typed (it may be a password) nor the whole command (only the first line, up to 80
  characters). Screenshot, thumbnail and health are left out: they are frequent reads, not actions.
- The screen usage notice (`tela_uso`) goes out when the conversation changes or 120 s after the last one,
  so the screenshot, which is frequent, does not become a notice on every read. The thumbnail does not wake
  the screen and does not count as usage.
- Every order that touches the folder, the screen or the browser goes on behalf of an agent: each agent has
  its own folder and its own screen. The `reinicia` order closes all screens and browsers and reconnects, and
  agents come back clean. The machine sends `ping` when its clock jumps (the computer
  slept) to check that the connection is still alive, and the server replies `pong`.
- The `saude` order returns `carga` (the last-minute load average divided by cores: 1 is
  everything busy), memory in MB, disk in GB, `ligadaHa` in seconds and how many screens are
  open.
- The machine program runs with `--servidor` and `--token` (or `BROTO_SERVIDOR` and `BROTO_TOKEN`);
  the data folder comes from `--raiz` or `BROTO_RAIZ`, and defaults to `~/.broto-maquina`. With
  `--computador` it uses this computer's real screen and mouse (ADR 0024).
- Only the program downloaded from the server (`maquina.js`) updates itself and goes back to the previous one if the new one
  hangs; running from source code, it does not. To restart, under systemd it is enough to exit
  (`Restart=always`); outside it, the program starts a fresh copy of itself and exits.
- Each agent's Xtigervnc listens only on a file socket with mode 0600, no TCP port: only the
  machine program opens the screen, and whoever watches goes through the server. The view-only filter lets
  through only what the screen asks for (format, encodings, frame requests, continuous updates
  and fence); keyboard, mouse, clipboard and screen size are left out, and a message
  the filter does not know cuts off the rest of the conversation instead of risking letting something through.
- Opening an address with the agent's browser already open uses a new tab in the same window; if it
  hung, it closes and opens another with the same profile, and the logins stay. Before opening, the machine
  closes any Chrome with the same profile (the person may have opened it from the dock): with the profile
  in use, the new one would only pass the address to the old one and exit, and the machine would be left without control.
- The screen thumbnail is a downscaled JPEG and never wakes a screen just to show itself.
- Per screen, the machine keeps the last use (even an old one) and the uses from the last 120 s, one per
  conversation and agent, up to 20. It is only a notice: recording never blocks or delays a screen action.
- The update only fetches the program over https or over http on the computer itself (loopback): over
  open http the program could be swapped on the way. Both downloads refuse
  redirects, the new file must match the announced sha256, a protocol older
  than the machine's never gets in and the same program is not tried twice (it stays in `.tentado`,
  also when it hung). The swap keeps the previous one by copy and puts the new one in place with a single rename,
  so a crash in the middle never leaves the machine without a program. The new one stays on trial (`.prova`) until it
  connects to the server; if the service starts it again still on trial, it hung and the previous one comes back.
  Any failure leaves the previous program in place.
