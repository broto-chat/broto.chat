# Database backup on the VPS

`instalar.sh` sets up a systemd timer (`broto-chat-copia.timer`) that, every night at 03:30 (with up to 10 minutes of random delay), makes a consistent copy of the database while the server is running. The method is the same as the desktop app: `VACUUM INTO`, called by `broto-servidor copia <file>`.

- Backups live in `/var/lib/broto-chat/copias` (same data folder as the server, only the `broto` user reads it), named `broto-YYYY-MM-DD_HH-MM-SS.db` (UTC time).
- The backup opens the database read-only and without migration: a newer binary does not touch the database of the running server. Afterwards it is recorded in the database, and the server health shows the night's one as the last backup.
- Only the 14 newest are kept. You can change that with `COPIAS_MANTER` in the file below.
- If the VPS was off at the time, the timer runs as soon as it is back (`Persistent=true`).
- See the state: `systemctl list-timers broto-chat-copia.timer` and `journalctl -u broto-chat-copia -n 20`. Make one now: `sudo systemctl start broto-chat-copia.service`.

## Warning: without BROTO_SECRET the backup does not restore the vault

The database keeps the vault secrets encrypted with keys derived from `BROTO_SECRET` (in `/etc/broto-chat.env`). A database backup **without that secret restores the conversations, but not the vault**. Keep `BROTO_SECRET` in a safe place outside the server (password manager), separate from the backups. The backup sent off site does not carry the secret either.

## Send an encrypted backup off site (optional)

A lost disk takes the local backups with it. To send a backup somewhere else, create `/etc/broto-chat-copia.env` with whatever you want. It holds keys, so only root reads it: owner `root:root` and permission `600` (systemd reads it as root and passes it to the service).

```
# cipher password (AES-256). Required to send. Do NOT use BROTO_SECRET; keep it outside the VPS.
COPIA_FORA_SENHA_ARQUIVO=/etc/broto-chat-copia.senha
# a folder (a mounted disk, NFS, rclone mount…)
COPIA_FORA_PASTA=/mnt/backup/broto
# or an S3-compatible store (needs the aws cli on the VPS)
COPIA_FORA_S3=s3://meu-bucket/broto
COPIA_FORA_ENDPOINT=https://s3.exemplo.com   # only if you are not on AWS
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
```

Create the password: `head -c 32 /dev/urandom | base64 | sudo tee /etc/broto-chat-copia.senha`, then `sudo chown broto /etc/broto-chat-copia.senha && sudo chmod 600 /etc/broto-chat-copia.senha`, and **copy that password outside the VPS**: without it the encrypted backup does not open.

Without the password the script sends nothing (it never uploads unencrypted). Files go as `broto-….db.enc`; in the off-site folder the 14 newest stay, in S3 cleanup is by the bucket's lifecycle rule.

The cipher keeps the off-site backup private, but does not yet protect against tampering: whoever can write to the bucket or the off-site folder can swap the file, and the restore does not notice. The integrity check (HMAC or `age`) comes in #556. Until then, leave write access to the destination to the VPS only.

## Restore

1. Stop the server: `sudo systemctl stop broto-chat`.
2. If the backup came from off site, open it: `openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in broto-….db.enc -out broto.db -pass file:/path/to/password`.
3. Keep the current database, just in case: `sudo mv /var/lib/broto-chat/broto.db /var/lib/broto-chat/broto.db.antes` and delete `broto.db-wal` and `broto.db-shm` if they exist.
4. Put the backup in place: `sudo cp /var/lib/broto-chat/copias/broto-YYYY-MM-DD_HH-MM-SS.db /var/lib/broto-chat/broto.db` (or the `broto.db` opened in step 2), then `sudo chown broto:broto /var/lib/broto-chat/broto.db && sudo chmod 600 /var/lib/broto-chat/broto.db`.
5. Check that `/etc/broto-chat.env` has the **same** `BROTO_SECRET` as before (on a new VPS, copy the old secret's file). With another secret the vault does not open.
6. Start: `sudo systemctl start broto-chat` and check `curl http://127.0.0.1:47821/api/health`.

On a new VPS: run `instalar.sh`, stop the service, swap `BROTO_SECRET` for the old one and continue from step 2.
