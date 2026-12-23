# broto.chat with Docker on a VPS

For those who prefer a container over `instalar.sh`. The image runs **without root**: the process is the `bun` user (uid 1000), owner of `/dados` only. The code in `/app` belongs to root and it cannot write there.

## Bring it up with HTTPS (Caddy) and nightly backup

1. Point a domain at the VPS IP (ports 80 and 443 open).
2. In the project folder, create the `.env` environment file with two lines:
   - `BROTO_DOMINIO=broto.exemplo.com`
   - `BROTO_SECRET=` followed by a secret of at least 32 characters (`head -c 48 /dev/urandom | base64 | tr -d '\n'`). Keep a copy **outside the server**: without it the database backup cannot open the vault (see `docs/copia-na-vps.md`).
3. `docker compose -f docker-compose.exemplo.yml up -d`.

Three services: `app` (no port on the host), `caddy` (80 and 443, automatic certificate) and `copia` (every night at 03:30 UTC it runs `VACUUM INTO` in `/dados/copias` and keeps the 14 newest; `COPIAS_MANTER` and `COPIA_HORA` adjust it). To make a backup now: `docker compose -f docker-compose.exemplo.yml exec copia sh /app/scripts/copia-noturna.sh uma-vez`.

`BROTO_VERSAO` pins the image version (default `latest`). Prefer pinning.

## Ready-made image

Each release (`v*` tag) publishes `ghcr.io/broto-chat/broto-chat:<version>` and `:latest` (amd64 and arm64). Image signing comes with T8.

## Old volume created as root

Anyone who already had the `dados` volume from an old image (root) fixes it once: `docker compose run --rm --user root --entrypoint chown app -R bun:bun /dados`.
