#!/bin/sh
# Signs SHA256SUMS with minisign (ADR 0072). Usage: sh scripts/assina-somas.sh <folder with SHA256SUMS>
# The secret key comes in MINISIGN_CHAVE_SECRETA (GitHub secret, key generated without a password).
# Without the key, it warns and exits without error: the release goes on with SHA256SUMS only, as today.
set -eu
PASTA="${1:?usage: assina-somas.sh <folder>}"
if [ -z "${MINISIGN_CHAVE_SECRETA:-}" ]; then
  echo "no MINISIGN_CHAVE_SECRETA: SHA256SUMS stays unsigned"
  exit 0
fi
command -v minisign >/dev/null || { echo "minisign is not installed" >&2; exit 1; }
umask 077
CHAVE="$(mktemp)"
trap 'rm -f "$CHAVE"' EXIT
printf '%s\n' "$MINISIGN_CHAVE_SECRETA" > "$CHAVE"
rm -f "$PASTA/SHA256SUMS.minisig"
minisign -S -s "$CHAVE" -m "$PASTA/SHA256SUMS" -x "$PASTA/SHA256SUMS.minisig" -t "broto.chat ${GITHUB_REF_NAME:-local}" < /dev/null
test -s "$PASTA/SHA256SUMS.minisig"
echo "signed: $PASTA/SHA256SUMS.minisig"
