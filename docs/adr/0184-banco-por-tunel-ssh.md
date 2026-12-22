# 0184. Database through an SSH tunnel open only during the query

- Status: accepted
- Date: 2026-12-17
- Related: 0104 (read-only Postgres database), 0098 (vault bound to the site)

## Context

`banco_consultar` (0104) only reaches a database the server's network already sees. A team's
production database is usually on a private network, behind a bastion. The options were bad: a
permanent tunnel on the VPS, open even when nobody queries, or putting the server inside the
database network.

## Decision

1. **The address says which tunnel to use.** `postgres://...?ssh=NOME` points to another vault
   item, which the agent must also have been granted. The parameter is removed from the address
   before connecting.
2. **The tunnel item** has `ssh://usuario@bastion:porta`, the `hostkey:` line with the bastion's
   public key, and the private key, without a passphrase. The reader accepts the text with or
   without line breaks (the vault password field strips the breaks) and rebuilds the key lines.
   User and host start with a letter or digit, so nothing becomes an `ssh` option.
3. **The tunnel opens per query.** The server writes the key and the `known_hosts` to a temporary
   folder (0600), runs `ssh -N -L 127.0.0.1:<free port>:<database host>:<port>` with
   `StrictHostKeyChecking=yes`, `BatchMode=yes` and `-F /dev/null`, waits for the port to accept
   connections (up to 15 s), runs the query through it and, at the end, kills the process and
   deletes the folder. The 0104 limits apply the same.
4. **The error gives the ssh reason** (the last two lines, up to 300 characters), never the key.
5. The Docker image now has the `openssh-client`.

## Consequences

- A team queries the private database with no tunnel open between queries and without the server on the database network.
- Each query pays for opening the tunnel (about one second).
- The real barrier remains on the other side: the key on the bastion should only forward the
  database port (`permitopen=`, no shell), and the database user only reads.
