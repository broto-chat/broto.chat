# 0042. Installer listens only on 127.0.0.1 by default

- Status: proposed
- Date: 2026-12-11

## Context

Without `--dominio` or `--tailscale`, `instalar.sh` brought the server up at `http://IP:port`, open to the
internet. The session cookie only goes out `Secure` with an https `PUBLIC_URL`, so password and session traveled
unprotected (#455).

## Decision

- Without `--dominio` or `--tailscale`, the server listens only on `127.0.0.1` (`HOST=127.0.0.1`). No public
  port is opened.
- The old mode (`HOST=0.0.0.0`, open HTTP) only exists with `--inseguro`, and the installer warns in red.
- At the end, the installer shows the SSH tunnel for first access: `ssh -L PORT:127.0.0.1:PORT user@server`.
- Whoever reinstalls a server that was open gets a warning that it now listens only locally, with the
  way to keep it open (`--inseguro`) or open it to the team (`--dominio`, `--tailscale`).
- `--atualizar` does not touch the environment, so it does not change how the server listens.

## Consequences

- Installing with no options is safe; opening to the world requires an explicit choice.
- First access needs SSH. For the team, the path remains a domain with HTTPS or Tailscale.
