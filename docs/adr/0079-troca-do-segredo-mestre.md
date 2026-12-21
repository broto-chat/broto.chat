# 0079. Master secret rotation (broto segredo trocar)

- Status: accepted
- Date: 2026-12-15
- Task: #473
- Related: [0011](0011-cifra-dos-segredos.md) (secret encryption), [0016](0016-cofre-de-credenciais.md) (vault)

## Context

Everything the server stores encrypted (vault, workspace tokens and keys, people's 2FA) uses a key
derived from `BROTO_SECRET`. If it leaks, there was no remedy short of losing the vault: changing
the value in the environment left everything unreadable.

## Decision

One command, `broto-servidor segredo-trocar` (and `broto segredo trocar`), with the server stopped:

1. **It refuses to run with the server up** (it answers on `/api/health`), so nobody writes with
   the old key after the rotation.
2. **Copy first**: `copias/pre-troca-segredo-<data>.db` (VACUUM INTO, 600, folder 700). It only
   opens with the old secret: keep it until you have checked the server.
3. **It decrypts everything with the current secret before writing.** A value that does not open
   means the wrong secret: the command stops without changing anything.
4. **It re-encrypts** `cofre.valor`, `segredos.valor` and `pessoas.totp` in a single transaction
   and, **inside it, reads back and checks** that each value opens with the new secret and gives
   the same content. If it fails, everything rolls back (ROLLBACK).
5. **It stores the new secret.** Randomly generated (or coming from `BROTO_SECRET_NOVO`). If the
   current secret comes from the environment, it requires `--ambiente ARQUIVO` (on the VPS,
   `/etc/broto-chat.env`) and rewrites only the `BROTO_SECRET=` line; otherwise it writes
   `DATA_DIR/segredo` (600). Before switching, the new one sits in `segredo.novo` (600) so it is not
   lost if the final write fails; it disappears when done. Each file with a secret is written to a
   `.tmp` (600) and renamed over the target, and the `.tmp` never stays behind.

**It never prints a secret**: the terminal and errors only contain counts and paths (tested).

**Before touching the database** the command checks that the environment file can be rewritten (all
`BROTO_SECRET=` lines, with `export`, spaces or quotes, are replaced; mode and owner are kept) and
grabs the database with `BEGIN IMMEDIATE` (short wait): if another process is writing, it stops
with "Nothing was changed". With `--ambiente`, the running server's port comes from the file's
`PORT=`. There is no lock file that the server holds: stop the server first (the command warns if
it finds one running, but it is not a guarantee; the database lock only catches a write in
progress).

## Out of scope

The desktop app stores the secret in the system keychain and has its own flow; this command applies
to the VPS, Docker and the terminal install. The desktop app's machine token (encrypted by
Electron) does not go through here. Sessions and access tokens do not derive from `BROTO_SECRET` and
do not change.

## Consequences

- A leaked secret has a remedy without losing the vault. After the rotation, run the command again
  if you suspect the new secret leaked too.
- The `pre-troca` copy and the nightly copies stay openable with the old secret. If the rotation was
  because of a leak, after checking the server delete those copies (or re-encrypt them) and discard
  the old secret. The command reminds you at the end.
- `BROTO_SECRET_NOVO` through the environment is visible to processes of the same user and in the
  shell history; without it, the secret is generated and never passes through the terminal. Reading
  from a file (`--novo-de`) is left for a future issue.
- Updating the service environment and restarting the server stays manual (the command says so at
  the end).
