# broto.chat on a VPS: install and update

One command installs the already compiled server on a Linux with systemd (Ubuntu, Debian, Fedora…), with no
Bun or git on the VPS, and leaves it always on. After that, a new version shows up on screen and goes in with one
click, or by itself overnight.

## Install

```bash
curl -fsSL https://raw.githubusercontent.com/broto-chat/broto-chat/main/instalar.sh | sh
```

With no option at all, the server listens only on `127.0.0.1` and no port is opened. At the end the installer
shows the SSH tunnel for the first access. For the team to get in, pick one of the two:

| Option | What it does |
|---|---|
| `--dominio broto.suaempresa.com` | a domain of yours pointing at the VPS; Caddy handles HTTPS and opens only ports 80 and 443 |
| `--tailscale` | only whoever is on your Tailscale network opens it, with HTTPS and without opening any port |

Options go after `sh -s --`, for example `… | sh -s -- --dominio broto.suaempresa.com`.

Other options:

| Option | What it does |
|---|---|
| `--porta N` | server port (default 47821) |
| `--versao V` | a specific version, instead of the newest |
| `--sem-tela` | does not install the agents' screen and browser (terminal and files only) |
| `--inseguro` | opens `http://IP:port` to the internet, without HTTPS. For testing only: password and session travel in the open |
| `--atualizar` | only swaps the program for the new version, keeping the data (see Update) |
| `--canal C` | `estavel` (default) or `beta`. Beta also receives pre-releases (`v0.3.0-beta.1`). The channel is kept and the updater follows it; to switch later, run `--atualizar --canal C` |
| `--sem-atualizar` | does not install the updater (no button or overnight update); updates only with `--atualizar` by hand |

### What the installer does

- Downloads the server from the release and checks the SHA-256. Without the sum, or with a different sum, it does not install.
- Creates the `broto` user, with no login, owner of the data only. The `broto-chat` service runs as it.
- Installs the agents' screen and browser (with apt), unless you use `--sem-tela`.
- Turns on the firewall (ufw) leaving only SSH and the ports of the chosen option. It never deletes rules that already
  exist and does not touch anything if there are other services on the network.
- Turns on the system's automatic security updates (unattended-upgrades).
- Turns on the database backup every night at 03:30 ([backup on the VPS](copia-na-vps.md)).
- Installs the broto.chat updater (see Update).

### Where everything is

| What | Where |
|---|---|
| Program | `/opt/broto-chat` (the previous version stays in `/opt/broto-chat.anterior`) |
| Data (database, agent folders, backups) | `/var/lib/broto-chat` |
| Environment and master secret | `/etc/broto-chat.env` (only root reads it) |
| Logs | `journalctl -u broto-chat` |

Keep the `BROTO_SECRET` from `/etc/broto-chat.env` outside the server. Without it, a database backup does not
open the vault.

## Update

### From the screen

Whoever owns the server (the owner of the first workspace) sees a banner at the top when there is a new version:
"The broto.chat server has version X", with **Update now** and **Later**. The server checks
every 6 hours.

In **Settings › Server** you find:

- the current and the new version, with what changes;
- **Update now** and **Check now**;
- **Update on its own overnight**, on by default.

After the click, the page shows "Updating…" and reloads by itself when the new version comes up,
within a minute or two. If the new one does not start, the previous one comes back by itself and the screen says why.

### On its own, overnight

Between 4 and 5 am on the server clock, if no agent is working, the new version goes in
by itself. A VPS is usually on UTC: 4 am UTC is 1 am in Brasília. A version that failed is not tried
again overnight; by the button, yes.

To turn it off, use the switch in Settings › Server.

### From the terminal

```bash
curl -fsSL https://raw.githubusercontent.com/broto-chat/broto-chat/main/instalar.sh | sudo sh -s -- --atualizar
```

It is the same thing the button does. To go back to a specific version, add `--versao 0.2.0`.

### Server installed before the button

Servers installed before the updater show this command on screen, in place of the button. Run
it once from the terminal: from then on the button and the overnight update work.

### How it works, and why it is safe

The server runs as `broto` and has no permission to swap its own program. The button only leaves a
file, `atualizar.pedido`, in the data folder. A systemd unit
(`broto-chat-atualiza.path`) sees the file and runs `/usr/local/sbin/broto-chat-atualiza` as root.

This updater reads nothing from inside the request: it checks that the file exists, deletes it and runs the
usual `--atualizar`, with the newest version and the SHA-256 checked. Even if someone broke into the
server, they could not choose the version or pass a command to root. Details in
[ADR 0058](adr/0058-versao-nova-do-servidor.md).

### When something goes wrong

- What the last update said: `sudo cat /var/lib/broto-chat/atualizar.log`.
- Whether the updater ran: `journalctl -u broto-chat-atualiza -n 30`.
- Whether the updater is waiting for the request: `systemctl status broto-chat-atualiza.path`.
- Whether the server started: `journalctl -u broto-chat -n 50` and `curl -s http://127.0.0.1:47821/api/health`.
- A new version that did not start stays in `/opt/broto-chat.quebrada`, for analysis.
- "could not download …/releases/latest/download/…" during install: GitHub does not yet have a
  published release with the server. See the repository's releases page.

## Docker

```bash
docker compose up -d          # http://localhost:3000; data lives in the "dados" volume
```

To update, in the broto.chat folder:

```bash
git pull && docker compose up -d --build
```

`docker-compose.yml` already sets `BROTO_INSTALACAO=docker`: the screen warns about the new version and shows this
command, with no button.

## Desktop app

The app for Mac, Windows and Linux updates itself. It looks for a new version every 6 hours, warns
once per version and shows the same banner at the top, with **Update now**. Overnight, with
"Update on its own" on in Settings › This computer, the version goes in by itself. On Mac and
Linux, if the new one fails to open twice in a row, the app goes back to the previous one.
