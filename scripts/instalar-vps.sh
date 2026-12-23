#!/bin/sh
# Moved: the server installer is now the root instalar.sh, which downloads the already
# built server (no Bun or git on the VPS). This one only translates the old options and calls the new one.
#
#   curl -fsSL https://raw.githubusercontent.com/broto-chat/broto.chat/main/instalar.sh | sh
set -eu
ARGS=""
while [ $# -gt 0 ]; do
  case "$1" in
    --publico)
      case "$2" in
        https://*) ARGS="$ARGS --dominio ${2#https://}" ;;
      esac
      shift 2 ;;
    --porta) ARGS="$ARGS --porta $2"; shift 2 ;;
    --sem-tela) ARGS="$ARGS --sem-tela"; shift ;;
    *) echo "unknown option: $1" >&2; exit 1 ;;
  esac
done
# shellcheck disable=SC2086
curl -fsSL https://raw.githubusercontent.com/broto-chat/broto.chat/main/instalar.sh | sh -s -- $ARGS
