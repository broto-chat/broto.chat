# 0072. Sign each release's SHA256SUMS (minisign)

- Status: proposed. The key is Enrick's: it only takes effect after he generates the pair and stores
  the secret key on GitHub (steps below). Until then nothing changes for those who install or
  update.
- Date: 2026-12-15
- Task: #462
- Completes: [0043](0043-assinatura-developer-id-e-notarizacao-do-mac.md)

## Context

The desktop app and `instalar.sh` check the file's SHA-256 against the release's `SHA256SUMS`. But
the `SHA256SUMS` comes from the same GitHub release as the file. Whoever can swap the release
(stolen account or token) swaps both together, and the check passes. The sum proves the download
arrived whole, not who made it. ADR 0043 solves this only on the Mac, and only with the Apple
account. The VPS server, Linux and Windows stay without proof of origin.

## Decision

**Sign the `SHA256SUMS` with minisign (Ed25519) and verify the signature before trusting the sum.**

- The publish job generates `SHA256SUMS.minisig` with `scripts/assina-somas.sh`, from the GitHub
  secret `MINISIGN_CHAVE_SECRETA` (key without a password). Without the secret, the release goes
  out as today, unsigned, and the script warns.
- The **public key** lives in the code (`CHAVE_PUBLICA` in `apps/desktop/src/assinatura.ts`, and the
  same one in `instalar.sh`), not in a setting: changing it goes through review.
- `confereAssinaturaDasSomas` uses only `node:crypto` (no new dependency). It accepts both minisign
  forms (`Ed`, over the file, and `ED`, over the BLAKE2b-512) and also checks the signed comment.
  It refuses an altered sum, a key with another id, a signature from another key with the same id,
  a tampered comment and a missing signature. With an empty public key it refuses everything.
- `SHA256SUMS.minisig` is redone together with `SHA256SUMS` when the Mac zips come in.

## In stages

1. This ADR, the verification module with tests and the signing step in the release. Nothing is
   wired to the updater or to `instalar.sh`: no behavior changes.
2. Enrick generates the key (below) and puts the public one in the code.
3. Wire the verification into `atualiza.ts` and `instalar.sh`, refusing a release without a
   matching signature. Only after the first signed release, so as not to lock out those who update
   today.

## How Enrick generates the key

1. On your own computer: `minisign -G -W -p broto.pub -s broto.key` (`-W` = no password, so CI can
   use it).
2. In GitHub › Settings › Secrets › Actions, create `MINISIGN_CHAVE_SECRETA` with the contents of
   `broto.key`.
3. Keep `broto.key` off your everyday computer (password vault) and delete the loose copy.
4. Send the second line of `broto.pub` (the public key) to go into the code.

## Consequences

- Whoever swaps the release without the secret key cannot make the app or the VPS accept the file.
- Losing the key forces a new app version to be released with another public key, by hand. Hence
  the copy in the vault.
- Whoever steals the GitHub secret signs in the project's name. The secret lives only in the
  publish job, which runs on tags.
- It does not cover the first install: whoever downloads `instalar.sh` or the app already trusts
  the key that comes with it. Checking the public key out of band (site, README) is left as a step
  for the careful reader.
