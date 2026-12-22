#!/bin/sh
# Nightly database copy for the compose setup (#461): every day at 03:30 UTC runs `copia` (VACUUM INTO,
# the same method as instalar.sh) into /dados/copias and keeps the newest COPIAS_MANTER (default 14).
# `sh copia-noturna.sh uma-vez` makes one copy now and exits.
set -eu
DADOS="${DATA_DIR:-/dados}"
PASTA="${COPIAS_DIR:-$DADOS/copias}"
MANTER="${COPIAS_MANTER:-14}"
HORA="${COPIA_HORA:-03:30}"
umask 077
mkdir -p "$PASTA"

faz_copia() {
  NOME="broto-$(date -u +%Y-%m-%d_%H-%M-%S).db"
  trap 'rm -f "$PASTA/$NOME.parcial"' EXIT
  bun /app/apps/server/src/main.ts copia "$PASTA/$NOME.parcial"
  mv "$PASTA/$NOME.parcial" "$PASTA/$NOME"
  trap - EXIT
  ls -1 "$PASTA" | grep '^broto-.*\.db$' | sort -r | tail -n +"$((MANTER + 1))" | while read -r velha; do
    rm -f "$PASTA/$velha"
  done
  echo "copy ready: $PASTA/$NOME"
}

if [ "${1:-}" = "uma-vez" ]; then
  faz_copia
  exit 0
fi

while :; do
  agora=$(date -u +%s)
  hoje=$(date -u +%Y-%m-%d)
  # GNU date (Debian image) or BSD date (test on the Mac)
  alvo=$(date -u -d "$hoje $HORA:00" +%s 2>/dev/null || date -u -j -f '%Y-%m-%d %H:%M:%S' "$hoje $HORA:00" +%s)
  [ "$alvo" -le "$agora" ] && alvo=$((alvo + 86400))
  sleep "$((alvo - agora))"
  faz_copia || echo "copy failed, trying again tomorrow" >&2
done
